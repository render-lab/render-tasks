import { describe, expect, it, vi } from "vitest";
import { applyLabelsImpl } from "../src/applyLabels.js";
import { listNewIssuesImpl } from "../src/listNewIssues.js";
import { openPRImpl } from "../src/openPR.js";
import { reviewPRImpl } from "../src/reviewPR.js";
import { mergeWhenGreenImpl } from "../src/mergeWhenGreen.js";
import { dispatchWorkflowImpl } from "../src/dispatchWorkflow.js";
import { searchCodeImpl } from "../src/searchCode.js";
import type { GitHubPort } from "../src/client.js";
import type { IssueDTO } from "../src/types.js";

const issue: IssueDTO = {
  number: 1,
  title: "t",
  body: "b",
  url: "u",
  labels: [],
  createdAt: "c",
  author: null,
};

/** Full GitHubPort with vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<GitHubPort> = {}): GitHubPort {
  return {
    listIssues: vi.fn(async () => []),
    addLabels: vi.fn(async () => {}),
    openPR: vi.fn(async () => ({
      number: 0,
      url: "",
      state: "open",
      merged: false,
      head: "",
      base: "",
    })),
    reviewPR: vi.fn(async () => ({ number: 0, reviewId: 0, event: "COMMENT" })),
    getPRChecksState: vi.fn(async () => "green" as const),
    mergePR: vi.fn(async () => ({ number: 0, merged: true, state: "closed" })),
    dispatchWorkflow: vi.fn(async () => ({
      workflowId: "",
      ref: "",
      dispatched: true,
    })),
    searchCode: vi.fn(async () => []),
    ...overrides,
  };
}

describe("listNewIssuesImpl", () => {
  it("parses the repo and delegates to the port with the default limit", async () => {
    const listIssues = vi.fn(async () => [issue]);
    const github = stubPort({ listIssues });

    const res = await listNewIssuesImpl(
      { repo: "render-lab/demo", sinceISO: "2026-07-01T00:00:00Z" },
      { github },
    );

    expect(res).toEqual([issue]);
    expect(listIssues).toHaveBeenCalledWith(
      "render-lab",
      "demo",
      "2026-07-01T00:00:00Z",
      50,
    );
  });
});

describe("applyLabelsImpl", () => {
  it("delegates to the port and echoes the request", async () => {
    const addLabels = vi.fn(async () => {});
    const github = stubPort({ addLabels });

    const res = await applyLabelsImpl(
      { repo: "a/b", issueNumber: 42, labels: ["bug", "p1"] },
      { github },
    );

    expect(addLabels).toHaveBeenCalledWith("a", "b", 42, ["bug", "p1"]);
    expect(res).toEqual({ issueNumber: 42, labels: ["bug", "p1"] });
  });
});

describe("openPRImpl", () => {
  it("parses the repo and delegates to the port, returning the DTO", async () => {
    const dto = {
      number: 12,
      url: "https://github.com/o/r/pull/12",
      state: "open",
      merged: false,
      head: "feature",
      base: "main",
    };
    const openPR = vi.fn(async () => dto);
    const github = stubPort({ openPR });

    const res = await openPRImpl(
      { repo: "o/r", title: "Add thing", head: "feature", base: "main", body: "why" },
      { github },
    );

    expect(openPR).toHaveBeenCalledWith("o", "r", {
      title: "Add thing",
      head: "feature",
      base: "main",
      body: "why",
      draft: undefined,
    });
    expect(res).toEqual(dto);
  });
});

describe("reviewPRImpl", () => {
  it("delegates the review event and body to the port", async () => {
    const reviewPR = vi.fn(async () => ({ number: 7, reviewId: 99, event: "APPROVE" }));
    const github = stubPort({ reviewPR });

    const res = await reviewPRImpl(
      { repo: "o/r", number: 7, event: "APPROVE", body: "lgtm" },
      { github },
    );

    expect(reviewPR).toHaveBeenCalledWith("o", "r", 7, "APPROVE", "lgtm");
    expect(res).toEqual({ number: 7, reviewId: 99, event: "APPROVE" });
  });
});

describe("mergeWhenGreenImpl", () => {
  it("throws (to trigger durable retry) while checks are pending", async () => {
    const port = { getPRChecksState: vi.fn(async () => "pending"), mergePR: vi.fn() } as any;
    await expect(
      mergeWhenGreenImpl({ repo: "o/r", number: 7 }, { github: port }),
    ).rejects.toThrow(/pending/i);
    expect(port.mergePR).not.toHaveBeenCalled();
  });
  it("merges when checks are green", async () => {
    const port = {
      getPRChecksState: vi.fn(async () => "green"),
      mergePR: vi.fn(async () => ({ number: 7, merged: true, state: "closed", sha: "abc" })),
    } as any;
    const res = await mergeWhenGreenImpl({ repo: "o/r", number: 7 }, { github: port });
    expect(res).toEqual({ number: 7, merged: true, state: "closed", sha: "abc" });
  });
  it("throws on failing checks so a human is alerted (no silent merge)", async () => {
    const port = { getPRChecksState: vi.fn(async () => "failing"), mergePR: vi.fn() } as any;
    await expect(
      mergeWhenGreenImpl({ repo: "o/r", number: 7 }, { github: port }),
    ).rejects.toThrow(/failing/i);
  });
  it("defaults the merge method to 'merge'", async () => {
    const mergePR = vi.fn(async () => ({ number: 7, merged: true, state: "closed" }));
    const github = stubPort({ getPRChecksState: vi.fn(async () => "green" as const), mergePR });
    await mergeWhenGreenImpl({ repo: "o/r", number: 7 }, { github });
    expect(mergePR).toHaveBeenCalledWith("o", "r", 7, "merge");
  });
});

describe("dispatchWorkflowImpl", () => {
  it("delegates the workflow id, ref, and inputs to the port", async () => {
    const dispatchWorkflow = vi.fn(async () => ({
      workflowId: "ci.yml",
      ref: "main",
      dispatched: true,
    }));
    const github = stubPort({ dispatchWorkflow });

    const res = await dispatchWorkflowImpl(
      { repo: "o/r", workflowId: "ci.yml", ref: "main", inputs: { env: "prod" } },
      { github },
    );

    expect(dispatchWorkflow).toHaveBeenCalledWith("o", "r", "ci.yml", "main", {
      env: "prod",
    });
    expect(res).toEqual({ workflowId: "ci.yml", ref: "main", dispatched: true });
  });
});

describe("searchCodeImpl", () => {
  it("delegates the query and default limit to the port", async () => {
    const hit = { repo: "o/r", path: "src/a.ts", url: "https://github.com/o/r/blob/main/src/a.ts" };
    const searchCode = vi.fn(async () => [hit]);
    const github = stubPort({ searchCode });

    const res = await searchCodeImpl({ query: "TODO" }, { github });

    expect(searchCode).toHaveBeenCalledWith("TODO", 30);
    expect(res).toEqual([hit]);
  });
});
