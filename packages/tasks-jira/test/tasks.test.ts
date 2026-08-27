import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createIssueImpl } from "../src/createIssue.js";
import { transitionImpl } from "../src/transition.js";
import { commentImpl } from "../src/comment.js";
import { jqlImpl } from "../src/jql.js";
import { getIssueImpl } from "../src/getIssue.js";
import { updateIssueImpl } from "../src/updateIssue.js";
import { assignIssueImpl } from "../src/assignIssue.js";
import { listTransitionsImpl } from "../src/listTransitions.js";
import { linkIssuesImpl } from "../src/linkIssues.js";
import { addAttachmentImpl } from "../src/addAttachment.js";
import type { JiraDeps } from "../src/client.js";
import type { JiraIssue, JiraIssueDetail, JiraTransition } from "../src/types.js";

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
    getIssue: vi.fn(
      async (): Promise<JiraIssueDetail> => ({
        key: "ENG-42",
        summary: "Login is broken",
        status: "In Progress",
        assignee: "Ada Lovelace",
        issueType: "Bug",
        url: "https://acme.atlassian.net/browse/ENG-42",
      }),
    ),
    updateIssue: vi.fn(async () => {}),
    assignIssue: vi.fn(async () => {}),
    listTransitions: vi.fn(async () => []),
    linkIssues: vi.fn(async () => {}),
    addAttachment: vi.fn(async () => ({ id: "att-1", filename: "log.txt" })),
    ...overrides,
  };
  return { deps: { jira }, jira };
}

describe("createIssueImpl", () => {
  it("builds the browse url from the returned key and defaults issueType to Task", async () => {
    const { deps, jira } = fakeDeps();

    const res = await createIssueImpl(
      fakeCtx(),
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
      fakeCtx(),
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

    const res = await transitionImpl(fakeCtx(), { issueKey: "ENG-42", to: "Done" }, deps);

    expect(jira.transition).toHaveBeenCalledWith("ENG-42", "Done");
    expect(res).toEqual({ issueKey: "ENG-42", to: "Done" });
  });
});

describe("commentImpl", () => {
  it("maps the returned comment id to commentId", async () => {
    const { deps, jira } = fakeDeps();

    const res = await commentImpl(fakeCtx(), { issueKey: "ENG-42", body: "on it" }, deps);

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

    const res = await jqlImpl(fakeCtx(), { jql: "project = ENG" }, deps);

    expect(jira.search).toHaveBeenCalledWith("project = ENG", 50);
    expect(res).toEqual(issues);
  });

  it("forwards an explicit limit", async () => {
    const { deps, jira } = fakeDeps();
    await jqlImpl(fakeCtx(), { jql: "assignee = currentUser()", limit: 10 }, deps);
    expect(jira.search).toHaveBeenCalledWith("assignee = currentUser()", 10);
  });
});

describe("getIssueImpl", () => {
  it("delegates to the port and returns the mapped issue DTO", async () => {
    const { deps, jira } = fakeDeps();

    const res = await getIssueImpl(fakeCtx(), { issueKey: "ENG-42" }, deps);

    expect(jira.getIssue).toHaveBeenCalledWith("ENG-42");
    expect(res).toEqual({
      key: "ENG-42",
      summary: "Login is broken",
      status: "In Progress",
      assignee: "Ada Lovelace",
      issueType: "Bug",
      url: "https://acme.atlassian.net/browse/ENG-42",
    });
  });
});

describe("updateIssueImpl", () => {
  it("forwards the fields and echoes { key, updated }", async () => {
    const { deps, jira } = fakeDeps();

    const res = await updateIssueImpl(
      fakeCtx(),
      { issueKey: "ENG-42", fields: { summary: "New title" } },
      deps,
    );

    expect(jira.updateIssue).toHaveBeenCalledWith("ENG-42", {
      summary: "New title",
    });
    expect(res).toEqual({ key: "ENG-42", updated: true });
  });
});

describe("assignIssueImpl", () => {
  it("forwards the account id and echoes { key, assigned }", async () => {
    const { deps, jira } = fakeDeps();

    const res = await assignIssueImpl(
      fakeCtx(),
      { issueKey: "ENG-42", accountId: "acc-123" },
      deps,
    );

    expect(jira.assignIssue).toHaveBeenCalledWith("ENG-42", "acc-123");
    expect(res).toEqual({ key: "ENG-42", assigned: true });
  });
});

describe("listTransitionsImpl", () => {
  it("delegates to the port and returns the transition list", async () => {
    const transitions: JiraTransition[] = [
      { id: "31", name: "Start Progress", toStatus: "In Progress" },
      { id: "41", name: "Done", toStatus: "Done" },
    ];
    const { deps, jira } = fakeDeps({
      listTransitions: vi.fn(async () => transitions),
    });

    const res = await listTransitionsImpl(fakeCtx(), { issueKey: "ENG-42" }, deps);

    expect(jira.listTransitions).toHaveBeenCalledWith("ENG-42");
    expect(res).toEqual(transitions);
  });
});

describe("linkIssuesImpl", () => {
  it("forwards type + both keys and echoes { linked }", async () => {
    const { deps, jira } = fakeDeps();

    const res = await linkIssuesImpl(
      fakeCtx(),
      { type: "Blocks", inwardIssue: "ENG-1", outwardIssue: "ENG-2" },
      deps,
    );

    expect(jira.linkIssues).toHaveBeenCalledWith("Blocks", "ENG-1", "ENG-2");
    expect(res).toEqual({ linked: true });
  });
});

describe("addAttachmentImpl", () => {
  it("delegates to the port and returns the mapped { id, filename }", async () => {
    const { deps, jira } = fakeDeps({
      addAttachment: vi.fn(async () => ({ id: "att-9", filename: "trace.log" })),
    });

    const res = await addAttachmentImpl(
      fakeCtx(),
      { issueKey: "ENG-42", filename: "trace.log", content: "boom" },
      deps,
    );

    expect(jira.addAttachment).toHaveBeenCalledWith(
      "ENG-42",
      "trace.log",
      "boom",
    );
    expect(res).toEqual({ id: "att-9", filename: "trace.log" });
  });
});
