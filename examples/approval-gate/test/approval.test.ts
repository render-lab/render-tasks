import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import {
  openThreadImpl,
  awaitReactionImpl,
  postMessageImpl,
} from "@render-lab/tasks-slack";
import { loadConfig } from "../src/config.js";

// Tier 1 composition test: wire the slack impls together with a fake Web API
// port. No network, no secrets. Proves the poll-until-approved contract — the
// gate throws (durably retries) until a human reacts, then resolves with the
// approver — the same shape approval.runApproval composes.
describe("approval-gate composition", () => {
  it("parks (throws to retry) until a human reacts, then resolves with the approver", async () => {
    const postThreaded = vi.fn(async () => ({ channel: "C1", ts: "1.1" }));
    // getReactions returns [] on the first poll, then a match on the second —
    // standing in for a human reacting between two durable retries.
    const getReactions = vi
      .fn()
      .mockResolvedValueOnce([] as Array<{ name: string; users: string[] }>)
      .mockResolvedValueOnce([{ name: "white_check_mark", users: ["U1"] }]);
    const web = { postThreaded, getReactions } as any;
    const deps = { slack: { post: async () => true }, web };

    // openThread posts the request and returns the thread anchor.
    const thread = await openThreadImpl(
      fakeCtx(),
      { channel: "C1", text: "Deploy to prod?" },
      deps,
    );
    expect(thread).toEqual({ channel: "C1", ts: "1.1" });

    // First poll: no reaction yet -> throws so the durable retry re-runs it.
    await expect(
      awaitReactionImpl(
        fakeCtx(),
        { channel: thread.channel, ts: thread.ts, emoji: "white_check_mark" },
        deps,
      ),
    ).rejects.toThrow(/no .*reaction/i);

    // Second poll (the durable retry): the approver has reacted -> resolves.
    const reaction = await awaitReactionImpl(
      fakeCtx(),
      { channel: thread.channel, ts: thread.ts, emoji: "white_check_mark" },
      deps,
    );
    expect(reaction).toEqual({
      channel: "C1",
      ts: "1.1",
      emoji: "white_check_mark",
      users: ["U1"],
    });
  });

  it("announces the outcome naming the approver", async () => {
    const post = vi.fn(async () => true);
    await postMessageImpl(
      fakeCtx(),
      { text: `Approved by <@U1> :white_check_mark:`, channel: "C1" },
      { slack: { post } },
    );
    expect(post.mock.calls[0]![0].text).toMatch(/Approved by <@U1>/);
  });
});

describe("loadConfig", () => {
  it("requires a channel", () => {
    expect(() => loadConfig({}, {})).toThrow(/channel/i);
  });

  it("defaults the emoji and derives the request text from it", () => {
    const cfg = loadConfig({}, { SLACK_CHANNEL: "C1" });
    expect(cfg.channel).toBe("C1");
    expect(cfg.emoji).toBe("white_check_mark");
    expect(cfg.text).toMatch(/:white_check_mark:/);
  });

  it("honors per-run overrides over env", () => {
    const cfg = loadConfig(
      { channel: "C9", emoji: "shipit", text: "Ship it?" },
      { SLACK_CHANNEL: "C1", APPROVAL_EMOJI: "thumbsup" },
    );
    expect(cfg).toEqual({ channel: "C9", emoji: "shipit", text: "Ship it?" });
  });
});
