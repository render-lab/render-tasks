import { describe, expect, it } from "vitest";
import {
  collectIssues,
  combineChecksState,
  isPullRequest,
  parseRepo,
  toFileContentsDTO,
  toIssueDTO,
  toPullRequestDetailDTO,
} from "../src/client.js";
import type { RawIssue } from "../src/client.js";

describe("parseRepo", () => {
  it("parses owner/name", () => {
    expect(parseRepo("render-lab/demo")).toEqual({ owner: "render-lab", repo: "demo" });
  });
  it("trims surrounding whitespace", () => {
    expect(parseRepo("  a/b  ")).toEqual({ owner: "a", repo: "b" });
  });
  it("rejects a missing slash", () => {
    expect(() => parseRepo("nope")).toThrow(/owner\/name/);
  });
  it("rejects extra path segments", () => {
    expect(() => parseRepo("a/b/c")).toThrow();
  });
});

describe("isPullRequest", () => {
  it("is true when pull_request is present", () => {
    expect(isPullRequest({ pull_request: { url: "..." } })).toBe(true);
  });
  it("is false otherwise", () => {
    expect(isPullRequest({})).toBe(false);
  });
});

describe("toIssueDTO", () => {
  it("flattens fields and normalizes string + object labels", () => {
    const dto = toIssueDTO({
      number: 7,
      title: "Crash",
      body: null,
      html_url: "https://github.com/x/y/issues/7",
      created_at: "2026-07-01T00:00:00Z",
      user: { login: "alice" },
      labels: ["bug", { name: "p1" }, { name: null }],
    });
    expect(dto).toEqual({
      number: 7,
      title: "Crash",
      body: "",
      url: "https://github.com/x/y/issues/7",
      labels: ["bug", "p1"],
      createdAt: "2026-07-01T00:00:00Z",
      author: "alice",
    });
  });

  it("handles a null author", () => {
    const dto = toIssueDTO({
      number: 1,
      title: "t",
      html_url: "u",
      created_at: "c",
      labels: [],
    });
    expect(dto.author).toBeNull();
  });
});

describe("toPullRequestDetailDTO", () => {
  it("flattens PR fields and refs", () => {
    expect(
      toPullRequestDetailDTO({
        number: 12,
        title: "Add feature",
        html_url: "https://github.com/o/r/pull/12",
        state: "open",
        merged: false,
        mergeable: true,
        draft: true,
        user: { login: "octocat" },
        head: { ref: "feature" },
        base: { ref: "main" },
      }),
    ).toEqual({
      number: 12,
      title: "Add feature",
      url: "https://github.com/o/r/pull/12",
      state: "open",
      merged: false,
      mergeable: true,
      draft: true,
      head: "feature",
      base: "main",
      author: "octocat",
      mergedAt: null,
      mergedBy: null,
      additions: 0,
      deletions: 0,
      comments: 0,
    });
  });

  it("surfaces merge analytics for a merged PR", () => {
    const dto = toPullRequestDetailDTO({
      number: 7,
      title: "Ship it",
      html_url: "u",
      state: "closed",
      merged: true,
      merged_at: "2026-08-01T12:00:00Z",
      merged_by: { login: "merger" },
      additions: 42,
      deletions: 9,
      comments: 3,
      head: { ref: "h" },
      base: { ref: "b" },
    });
    expect(dto).toMatchObject({
      merged: true,
      mergedAt: "2026-08-01T12:00:00Z",
      mergedBy: "merger",
      additions: 42,
      deletions: 9,
      comments: 3,
    });
  });

  it("defaults merged/mergeable/draft when absent", () => {
    const dto = toPullRequestDetailDTO({
      number: 1,
      html_url: "u",
      state: "closed",
      head: { ref: "h" },
      base: { ref: "b" },
    });
    expect(dto).toMatchObject({ merged: false, mergeable: null, draft: false });
  });
});

describe("toFileContentsDTO", () => {
  it("decodes a base64 blob to UTF-8 and reports encoding utf-8", () => {
    expect(
      toFileContentsDTO({
        path: "README.md",
        content: Buffer.from("# Hello", "utf-8").toString("base64"),
        sha: "abc123",
        encoding: "base64",
      }),
    ).toEqual({
      path: "README.md",
      content: "# Hello",
      sha: "abc123",
      encoding: "utf-8",
    });
  });

  it("passes through already-decoded content for a non-base64 encoding", () => {
    const dto = toFileContentsDTO({
      path: "a.txt",
      content: "plain",
      sha: "s",
      encoding: "utf-8",
    });
    expect(dto.content).toBe("plain");
  });
});

function issue(number: number, isPr = false): RawIssue {
  return {
    number,
    title: `#${number}`,
    html_url: `u/${number}`,
    created_at: "c",
    labels: [],
    ...(isPr ? { pull_request: { url: "p" } } : {}),
  };
}

async function* pagesOf(...batches: RawIssue[][]): AsyncGenerator<{ data: RawIssue[] }> {
  for (const b of batches) yield { data: b };
}

describe("collectIssues", () => {
  it("skips PRs and stops at limit within a page", async () => {
    const res = await collectIssues(pagesOf([issue(1, true), issue(2), issue(3), issue(4)]), 2);
    expect(res.map((i) => i.number)).toEqual([2, 3]);
  });

  it("accumulates across pages when the first page is mostly PRs", async () => {
    // Page 1 has only one real issue among PRs — the fix must pull from page 2.
    const res = await collectIssues(
      pagesOf([issue(1, true), issue(2, true), issue(3)], [issue(4), issue(5)]),
      3,
    );
    expect(res.map((i) => i.number)).toEqual([3, 4, 5]);
  });

  it("returns all non-PR issues when limit exceeds the total", async () => {
    const res = await collectIssues(pagesOf([issue(1), issue(2, true)], [issue(3)]), 100);
    expect(res.map((i) => i.number)).toEqual([1, 3]);
  });

  it("returns [] for a non-positive limit", async () => {
    expect(await collectIssues(pagesOf([issue(1)]), 0)).toEqual([]);
  });
});

describe("combineChecksState", () => {
  const green = { state: "success", total: 1 };

  it("is pending while any check run is not completed", () => {
    expect(
      combineChecksState(
        [{ status: "in_progress", conclusion: null }],
        green,
      ),
    ).toBe("pending");
  });

  it("is failing when a check run concludes in failure", () => {
    expect(
      combineChecksState(
        [{ status: "completed", conclusion: "failure" }],
        green,
      ),
    ).toBe("failing");
  });

  it("is failing when the combined commit status failed", () => {
    expect(
      combineChecksState(
        [{ status: "completed", conclusion: "success" }],
        { state: "failure", total: 2 },
      ),
    ).toBe("failing");
  });

  it("is green when check runs pass and no statuses are reported", () => {
    // combined-status API reports "pending" with total 0 when only check runs
    // gate the PR — that must not wedge the merge gate forever.
    expect(
      combineChecksState(
        [{ status: "completed", conclusion: "success" }],
        { state: "pending", total: 0 },
      ),
    ).toBe("green");
  });

  it("is green when everything passes", () => {
    expect(
      combineChecksState(
        [{ status: "completed", conclusion: "success" }],
        green,
      ),
    ).toBe("green");
  });
});
