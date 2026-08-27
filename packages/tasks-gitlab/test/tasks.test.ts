import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { listMergeRequestsImpl } from "../src/listMergeRequests.js";
import { mergeWhenGreenImpl } from "../src/mergeWhenGreen.js";
import { createIssueImpl } from "../src/createIssue.js";
import { commentImpl } from "../src/comment.js";
import { createMergeRequestImpl } from "../src/createMergeRequest.js";
import { getMergeRequestImpl } from "../src/getMergeRequest.js";
import { triggerPipelineImpl } from "../src/triggerPipeline.js";
import { getPipelineStatusImpl } from "../src/getPipelineStatus.js";
import { getIssueImpl } from "../src/getIssue.js";
import { closeIssueImpl } from "../src/closeIssue.js";
import type { GitLabDeps, GitLabPort } from "../src/client.js";
import type { Issue, MergeRequest, Pipeline } from "../src/types.js";

const mr: MergeRequest = {
  iid: 7,
  title: "Add widget",
  state: "opened",
  webUrl: "https://gitlab.com/acme/app/-/merge_requests/7",
  sourceBranch: "feature/widget",
  targetBranch: "main",
};

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<GitLabPort>): GitLabDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    gitlab: {
      listMergeRequests: port.listMergeRequests ?? (notCalled("listMergeRequests") as any),
      getMrChecksState: port.getMrChecksState ?? (notCalled("getMrChecksState") as any),
      mergeMr: port.mergeMr ?? (notCalled("mergeMr") as any),
      createIssue: port.createIssue ?? (notCalled("createIssue") as any),
      comment: port.comment ?? (notCalled("comment") as any),
      createMergeRequest: port.createMergeRequest ?? (notCalled("createMergeRequest") as any),
      getMergeRequest: port.getMergeRequest ?? (notCalled("getMergeRequest") as any),
      triggerPipeline: port.triggerPipeline ?? (notCalled("triggerPipeline") as any),
      getPipelineStatus: port.getPipelineStatus ?? (notCalled("getPipelineStatus") as any),
      getIssue: port.getIssue ?? (notCalled("getIssue") as any),
      closeIssue: port.closeIssue ?? (notCalled("closeIssue") as any),
    },
  };
}

const pipeline: Pipeline = {
  id: 501,
  status: "pending",
  webUrl: "https://gitlab.com/acme/app/-/pipelines/501",
};

const issue: Issue = {
  iid: 42,
  title: "Bug",
  state: "opened",
  webUrl: "https://gitlab.com/acme/app/-/issues/42",
};

describe("listMergeRequestsImpl", () => {
  it("passes project/state/limit to the port and returns the DTOs unchanged", async () => {
    const listMergeRequests = vi.fn(async () => [mr]);

    const res = await listMergeRequestsImpl(
      fakeCtx(),
      { project: "acme/app", state: "opened", limit: 10 },
      fakeDeps({ listMergeRequests }),
    );

    expect(listMergeRequests).toHaveBeenCalledWith("acme/app", "opened", 10);
    expect(res).toEqual([mr]);
  });

  it("forwards undefined state/limit when omitted", async () => {
    const listMergeRequests = vi.fn(async () => []);

    await listMergeRequestsImpl(
      fakeCtx(),
      { project: "acme/app" },
      fakeDeps({ listMergeRequests }),
    );

    expect(listMergeRequests).toHaveBeenCalledWith("acme/app", undefined, undefined);
  });
});

describe("mergeWhenGreenImpl", () => {
  it("throws (to trigger durable retry) while checks are pending", async () => {
    const getMrChecksState = vi.fn(async () => "pending" as const);
    const mergeMr = vi.fn();
    await expect(
      mergeWhenGreenImpl(
        fakeCtx(),
        { project: "acme/app", iid: 7 },
        fakeDeps({ getMrChecksState, mergeMr: mergeMr as any }),
      ),
    ).rejects.toThrow(/pending/i);
    expect(mergeMr).not.toHaveBeenCalled();
  });

  it("throws on failing checks so a human is alerted (no silent merge)", async () => {
    const getMrChecksState = vi.fn(async () => "failing" as const);
    const mergeMr = vi.fn();
    await expect(
      mergeWhenGreenImpl(
        fakeCtx(),
        { project: "acme/app", iid: 7 },
        fakeDeps({ getMrChecksState, mergeMr: mergeMr as any }),
      ),
    ).rejects.toThrow(/failing/i);
    expect(mergeMr).not.toHaveBeenCalled();
  });

  it("merges when checks are green", async () => {
    const getMrChecksState = vi.fn(async () => "green" as const);
    const mergeMr = vi.fn(async () => ({ iid: 7, merged: true, state: "merged" }));

    const res = await mergeWhenGreenImpl(
      fakeCtx(),
      { project: "acme/app", iid: 7 },
      fakeDeps({ getMrChecksState, mergeMr }),
    );

    expect(getMrChecksState).toHaveBeenCalledWith("acme/app", 7);
    expect(mergeMr).toHaveBeenCalledWith("acme/app", 7);
    expect(res).toEqual({ iid: 7, merged: true, state: "merged" });
  });
});

describe("createIssueImpl", () => {
  it("delegates to the port and maps webUrl to url", async () => {
    const createIssue = vi.fn(async () => ({
      iid: 42,
      webUrl: "https://gitlab.com/acme/app/-/issues/42",
    }));

    const res = await createIssueImpl(
      fakeCtx(),
      { project: "acme/app", title: "Bug", description: "It broke", labels: ["bug"] },
      fakeDeps({ createIssue }),
    );

    expect(createIssue).toHaveBeenCalledWith("acme/app", {
      title: "Bug",
      description: "It broke",
      labels: ["bug"],
    });
    expect(res).toEqual({
      iid: 42,
      url: "https://gitlab.com/acme/app/-/issues/42",
    });
  });
});

describe("commentImpl", () => {
  it("defaults kind to 'issue' and echoes the note id", async () => {
    const comment = vi.fn(async () => ({ id: 99 }));

    const res = await commentImpl(
      fakeCtx(),
      { project: "acme/app", iid: 42, body: "thanks" },
      fakeDeps({ comment }),
    );

    expect(comment).toHaveBeenCalledWith("acme/app", "issue", 42, "thanks");
    expect(res).toEqual({ iid: 42, noteId: 99 });
  });

  it("forwards an explicit merge_request kind", async () => {
    const comment = vi.fn(async () => ({ id: 100 }));

    const res = await commentImpl(
      fakeCtx(),
      { project: "acme/app", iid: 7, body: "LGTM", kind: "merge_request" },
      fakeDeps({ comment }),
    );

    expect(comment).toHaveBeenCalledWith("acme/app", "merge_request", 7, "LGTM");
    expect(res).toEqual({ iid: 7, noteId: 100 });
  });
});

describe("createMergeRequestImpl", () => {
  it("passes branches/title/description to the port and returns the DTO", async () => {
    const createMergeRequest = vi.fn(async () => mr);

    const res = await createMergeRequestImpl(
      fakeCtx(),
      {
        project: "acme/app",
        sourceBranch: "feature/widget",
        targetBranch: "main",
        title: "Add widget",
        description: "adds a widget",
      },
      fakeDeps({ createMergeRequest }),
    );

    expect(createMergeRequest).toHaveBeenCalledWith("acme/app", {
      sourceBranch: "feature/widget",
      targetBranch: "main",
      title: "Add widget",
      description: "adds a widget",
    });
    expect(res).toEqual(mr);
  });

  it("forwards undefined description when omitted", async () => {
    const createMergeRequest = vi.fn(async () => mr);

    await createMergeRequestImpl(
      fakeCtx(),
      {
        project: "acme/app",
        sourceBranch: "feature/widget",
        targetBranch: "main",
        title: "Add widget",
      },
      fakeDeps({ createMergeRequest }),
    );

    expect(createMergeRequest).toHaveBeenCalledWith("acme/app", {
      sourceBranch: "feature/widget",
      targetBranch: "main",
      title: "Add widget",
      description: undefined,
    });
  });
});

describe("getMergeRequestImpl", () => {
  it("passes project/iid to the port and returns the DTO unchanged", async () => {
    const getMergeRequest = vi.fn(async () => mr);

    const res = await getMergeRequestImpl(
      fakeCtx(),
      { project: "acme/app", iid: 7 },
      fakeDeps({ getMergeRequest }),
    );

    expect(getMergeRequest).toHaveBeenCalledWith("acme/app", 7);
    expect(res).toEqual(mr);
  });
});

describe("triggerPipelineImpl", () => {
  it("passes project/ref to the port and returns the pipeline DTO", async () => {
    const triggerPipeline = vi.fn(async () => pipeline);

    const res = await triggerPipelineImpl(
      fakeCtx(),
      { project: "acme/app", ref: "main" },
      fakeDeps({ triggerPipeline }),
    );

    expect(triggerPipeline).toHaveBeenCalledWith("acme/app", "main");
    expect(res).toEqual(pipeline);
  });
});

describe("getPipelineStatusImpl", () => {
  it("passes project/id to the port and returns the pipeline DTO", async () => {
    const getPipelineStatus = vi.fn(async () => ({ ...pipeline, status: "success" }));

    const res = await getPipelineStatusImpl(
      fakeCtx(),
      { project: "acme/app", id: 501 },
      fakeDeps({ getPipelineStatus }),
    );

    expect(getPipelineStatus).toHaveBeenCalledWith("acme/app", 501);
    expect(res).toEqual({ ...pipeline, status: "success" });
  });
});

describe("getIssueImpl", () => {
  it("passes project/iid to the port and returns the issue DTO", async () => {
    const getIssue = vi.fn(async () => issue);

    const res = await getIssueImpl(
      fakeCtx(),
      { project: "acme/app", iid: 42 },
      fakeDeps({ getIssue }),
    );

    expect(getIssue).toHaveBeenCalledWith("acme/app", 42);
    expect(res).toEqual(issue);
  });
});

describe("closeIssueImpl", () => {
  it("passes project/iid to the port and returns the closed state", async () => {
    const closeIssue = vi.fn(async () => ({ iid: 42, state: "closed" }));

    const res = await closeIssueImpl(
      fakeCtx(),
      { project: "acme/app", iid: 42 },
      fakeDeps({ closeIssue }),
    );

    expect(closeIssue).toHaveBeenCalledWith("acme/app", 42);
    expect(res).toEqual({ iid: 42, state: "closed" });
  });
});
