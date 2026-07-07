import { describe, expect, it, vi } from "vitest";
import { applyLabelsImpl } from "../src/applyLabels.js";
import { listNewIssuesImpl } from "../src/listNewIssues.js";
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

describe("listNewIssuesImpl", () => {
  it("parses the repo and delegates to the port with the default limit", async () => {
    const listIssues = vi.fn(async () => [issue]);
    const github: GitHubPort = { listIssues, addLabels: vi.fn(async () => {}) };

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
    const github: GitHubPort = { listIssues: vi.fn(async () => []), addLabels };

    const res = await applyLabelsImpl(
      { repo: "a/b", issueNumber: 42, labels: ["bug", "p1"] },
      { github },
    );

    expect(addLabels).toHaveBeenCalledWith("a", "b", 42, ["bug", "p1"]);
    expect(res).toEqual({ issueNumber: 42, labels: ["bug", "p1"] });
  });
});
