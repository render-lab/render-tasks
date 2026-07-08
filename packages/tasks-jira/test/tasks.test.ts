import { describe, expect, it, vi } from "vitest";
import { createIssueImpl } from "../src/createIssue.js";
import { transitionImpl } from "../src/transition.js";
import { commentImpl } from "../src/comment.js";
import { jqlImpl } from "../src/jql.js";
import type { JiraDeps } from "../src/client.js";
import type { JiraIssue } from "../src/types.js";

/** A fake JiraPort that records calls and returns canned data. */
function fakeDeps(
  overrides: Partial<JiraDeps["jira"]> = {},
): { deps: JiraDeps; jira: JiraDeps["jira"] } {
  const jira: JiraDeps["jira"] = {
    baseUrl: "https://acme.atlassian.net",
    createIssue: vi.fn(async () => ({ id: "10001", key: "ENG-42" })),
    transition: vi.fn(async () => {}),
    comment: vi.fn(async () => ({ id: "c-99" })),
    search: vi.fn(async () => []),
    ...overrides,
  };
  return { deps: { jira }, jira };
}

describe("createIssueImpl", () => {
  it("builds the browse url from the returned key and defaults issueType to Task", async () => {
    const { deps, jira } = fakeDeps();

    const res = await createIssueImpl(
      { projectKey: "ENG", summary: "Login is broken" },
      deps,
    );

    // issueType defaults to "Task" and the mapped fields reach the port.
    expect(jira.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        project: { key: "ENG" },
        summary: "Login is broken",
        issuetype: { name: "Task" },
      }),
    );
    // url is built from baseUrl + the key the port returned.
    expect(res).toEqual({
      id: "10001",
      key: "ENG-42",
      url: "https://acme.atlassian.net/browse/ENG-42",
    });
  });

  it("honors an explicit issueType, labels, and description (as ADF)", async () => {
    const { deps, jira } = fakeDeps();

    await createIssueImpl(
      {
        projectKey: "OPS",
        summary: "Rotate keys",
        description: "Rotate all prod keys.",
        issueType: "Bug",
        labels: ["security", "urgent"],
      },
      deps,
    );

    const fields = (jira.createIssue as ReturnType<typeof vi.fn>).mock
      .calls[0]![0] as Record<string, unknown>;
    expect(fields.issuetype).toEqual({ name: "Bug" });
    expect(fields.labels).toEqual(["security", "urgent"]);
    // description is converted to an Atlassian Document Format doc, not a raw string.
    expect(fields.description).toMatchObject({ type: "doc", version: 1 });
  });
});

describe("transitionImpl", () => {
  it("delegates to the port and echoes the target", async () => {
    const { deps, jira } = fakeDeps();

    const res = await transitionImpl({ issueKey: "ENG-42", to: "Done" }, deps);

    expect(jira.transition).toHaveBeenCalledWith("ENG-42", "Done");
    expect(res).toEqual({ issueKey: "ENG-42", to: "Done" });
  });
});

describe("commentImpl", () => {
  it("maps the returned comment id to commentId", async () => {
    const { deps, jira } = fakeDeps();

    const res = await commentImpl({ issueKey: "ENG-42", body: "on it" }, deps);

    expect(jira.comment).toHaveBeenCalledWith("ENG-42", "on it");
    expect(res).toEqual({ issueKey: "ENG-42", commentId: "c-99" });
  });
});

describe("jqlImpl", () => {
  it("passes the jql and a default limit, returning the mapped issues", async () => {
    const issues: JiraIssue[] = [
      {
        key: "ENG-1",
        summary: "First",
        status: "To Do",
        url: "https://acme.atlassian.net/browse/ENG-1",
      },
    ];
    const { deps, jira } = fakeDeps({ search: vi.fn(async () => issues) });

    const res = await jqlImpl({ jql: "project = ENG" }, deps);

    expect(jira.search).toHaveBeenCalledWith("project = ENG", 50);
    expect(res).toEqual(issues);
  });

  it("forwards an explicit limit", async () => {
    const { deps, jira } = fakeDeps();
    await jqlImpl({ jql: "assignee = currentUser()", limit: 10 }, deps);
    expect(jira.search).toHaveBeenCalledWith("assignee = currentUser()", 10);
  });
});
