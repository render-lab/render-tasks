import { describe, expect, it, vi } from "vitest";
import { listNewErrorsImpl } from "../src/listNewErrors.js";
import { getIssueImpl } from "../src/getIssue.js";
import { resolveIssueImpl } from "../src/resolveIssue.js";
import { assignIssueImpl } from "../src/assignIssue.js";
import type { SentryDeps, SentryPort } from "../src/client.js";
import type { SentryIssue } from "../src/types.js";

const issue: SentryIssue = {
  id: "1234",
  shortId: "BACKEND-1A",
  title: "TypeError: cannot read property 'x' of undefined",
  culprit: "app/handler in process",
  level: "error",
  count: 42,
  permalink: "https://sentry.io/organizations/acme/issues/1234/",
  firstSeen: "2026-07-01T00:00:00Z",
  lastSeen: "2026-07-08T00:00:00Z",
  status: "unresolved",
};

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<SentryPort>): SentryDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    sentry: {
      listIssues: port.listIssues ?? (notCalled("listIssues") as any),
      getIssue: port.getIssue ?? (notCalled("getIssue") as any),
      updateIssue: port.updateIssue ?? (notCalled("updateIssue") as any),
    },
  };
}

describe("listNewErrorsImpl", () => {
  it("passes project/query/limit to the port and returns the DTOs unchanged", async () => {
    const listIssues = vi.fn(async () => [issue]);

    const res = await listNewErrorsImpl(
      { project: "backend", query: "is:unresolved", limit: 25 },
      fakeDeps({ listIssues }),
    );

    expect(listIssues).toHaveBeenCalledWith("backend", "is:unresolved", 25);
    expect(res).toEqual([issue]);
  });

  it("forwards undefined query/limit when omitted", async () => {
    const listIssues = vi.fn(async () => []);

    await listNewErrorsImpl({ project: "backend" }, fakeDeps({ listIssues }));

    expect(listIssues).toHaveBeenCalledWith("backend", undefined, undefined);
  });
});

describe("getIssueImpl", () => {
  it("delegates to the port by issueId", async () => {
    const getIssue = vi.fn(async () => issue);

    const res = await getIssueImpl({ issueId: "1234" }, fakeDeps({ getIssue }));

    expect(getIssue).toHaveBeenCalledWith("1234");
    expect(res).toEqual(issue);
  });
});

describe("resolveIssueImpl", () => {
  it("patches status to resolved and echoes the resulting status", async () => {
    const updateIssue = vi.fn(async () => ({ ...issue, status: "resolved" }));

    const res = await resolveIssueImpl(
      { issueId: "1234" },
      fakeDeps({ updateIssue }),
    );

    expect(updateIssue).toHaveBeenCalledWith("1234", { status: "resolved" });
    expect(res).toEqual({ issueId: "1234", status: "resolved" });
  });
});

describe("assignIssueImpl", () => {
  it("patches assignedTo and echoes the assignee", async () => {
    const updateIssue = vi.fn(async () => issue);

    const res = await assignIssueImpl(
      { issueId: "1234", assignee: "user:99" },
      fakeDeps({ updateIssue }),
    );

    expect(updateIssue).toHaveBeenCalledWith("1234", { assignedTo: "user:99" });
    expect(res).toEqual({ issueId: "1234", assignee: "user:99" });
  });
});
