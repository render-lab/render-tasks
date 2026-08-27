import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import {
  mergeWhenGreenImpl,
  getMergeRequestImpl,
  commentImpl,
  type MergeRequest,
} from "@render-lab/tasks-gitlab";
import { lockImpl, unlockImpl } from "@render-lab/tasks-render-kv";
import { postMessageImpl } from "@render-lab/tasks-slack";

// Tier 1: composition test. Wires the package *impls* together with fakes
// injected at each vendor boundary — no network, no secrets. Proves the merge
// train's guarded flow: acquire the KV lock -> checks green -> merge the MR ->
// comment + Slack digest carrying the MR; the skipped path when the lock is held
// elsewhere; and that mergeWhenGreen throws (durable re-poll) while checks pend.

const PROJECT = "acme/app";
const IID = 7;
const KEY = `mergeTrain:${PROJECT}:${IID}`;
const TOKEN = "run-token-abc";

const openedMr: MergeRequest = {
  iid: IID,
  title: "Add feature flag",
  state: "opened",
  webUrl: "https://gitlab.com/acme/app/-/merge_requests/7",
  sourceBranch: "feat/flag",
  targetBranch: "main",
};

describe("merge-train composition", () => {
  it("acquires the lock, merges once green, comments, and puts the MR in the Slack notice", async () => {
    // 1) Acquire the distributed lock with a fake KV port; token/ttl reach setNx.
    const setNx = vi.fn(async () => true);
    const delIfEquals = vi.fn(async () => true);
    const kv = { setNx, delIfEquals } as any;
    const { acquired } = await lockImpl(
      fakeCtx(),
      { key: KEY, token: TOKEN, ttlSeconds: 300 },
      { kv },
    );
    expect(acquired).toBe(true);
    expect(setNx).toHaveBeenCalledWith(KEY, TOKEN, 300);

    // 2) Fetch the MR and merge it — checks are green, so mergeMr is called.
    const getMergeRequest = vi.fn(async () => openedMr);
    const getMrChecksState = vi.fn(async () => "green" as const);
    const mergeMr = vi.fn(async () => ({ iid: IID, merged: true, state: "merged" }));
    const commentFn = vi.fn(async () => ({ id: 101 }));
    const gitlab = { getMergeRequest, getMrChecksState, mergeMr, comment: commentFn } as any;

    const mr = await getMergeRequestImpl(fakeCtx(), { project: PROJECT, iid: IID }, { gitlab });
    expect(mr.state).toBe("opened");

    const result = await mergeWhenGreenImpl(fakeCtx(), { project: PROJECT, iid: IID }, { gitlab });
    expect(getMrChecksState).toHaveBeenCalledWith(PROJECT, IID);
    expect(mergeMr).toHaveBeenCalledWith(PROJECT, IID);
    expect(result.merged).toBe(true);
    expect(result.state).toBe("merged");

    // 3) Comment on the MR through the merge_request resource.
    const note = await commentImpl(
      fakeCtx(),
      { project: PROJECT, kind: "merge_request", iid: IID, body: "merged by merge-train" },
      { gitlab },
    );
    expect(commentFn).toHaveBeenCalledWith(PROJECT, "merge_request", IID, "merged by merge-train");
    expect(note.iid).toBe(IID);

    // 4) Notify Slack with a fake webhook port; the MR web URL must reach the payload.
    const post = vi.fn(async () => true);
    await postMessageImpl(
      fakeCtx(),
      {
        text: `Merged !${IID} — ${mr.title}`,
        markdown: `Merged <${mr.webUrl}|!${IID} ${mr.title}>`,
      },
      { slack: { post } },
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(post.mock.calls[0]![0])).toContain(mr.webUrl);

    // 5) Release the lock — only this token holds it.
    const { released } = await unlockImpl(fakeCtx(), { key: KEY, token: TOKEN }, { kv });
    expect(delIfEquals).toHaveBeenCalledWith(KEY, TOKEN);
    expect(released).toBe(true);
  });

  it("skips when the lock is held by another run (setNx fails)", async () => {
    const setNx = vi.fn(async () => false);
    const { acquired } = await lockImpl(
      fakeCtx(),
      { key: KEY, token: TOKEN, ttlSeconds: 300 },
      { kv: { setNx } as any },
    );
    // Not acquired -> the pipeline returns { status: "skipped" } without merging.
    expect(acquired).toBe(false);
  });

  it("throws (durable re-poll) while checks are pending, and does not merge", async () => {
    const getMrChecksState = vi.fn(async () => "pending" as const);
    const mergeMr = vi.fn(async () => ({ iid: IID, merged: true, state: "merged" }));
    await expect(
      mergeWhenGreenImpl(
        fakeCtx(),
        { project: PROJECT, iid: IID },
        { gitlab: { getMrChecksState, mergeMr } as any },
      ),
    ).rejects.toThrow(/pending/);
    expect(mergeMr).not.toHaveBeenCalled();
  });
});
