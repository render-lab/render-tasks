import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { listNewErrorsImpl } from "../src/listNewErrors.js";
import { getIssueImpl } from "../src/getIssue.js";
import { resolveIssueImpl } from "../src/resolveIssue.js";
import { assignIssueImpl } from "../src/assignIssue.js";
import { getLatestEventImpl } from "../src/getLatestEvent.js";
import { ignoreIssueImpl } from "../src/ignoreIssue.js";
import { addCommentImpl } from "../src/addComment.js";
import { listEventsImpl } from "../src/listEvents.js";
import { listProjectsImpl } from "../src/listProjects.js";
import { toSentryEvent, toSentryProject } from "../src/client.js";
import type { SentryDeps, SentryPort } from "../src/client.js";
import type { SentryEvent, SentryIssue, SentryProject } from "../src/types.js";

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

const event: SentryEvent = {
  id: "abcd",
  eventId: "0".repeat(32),
  message: "boom",
  title: "TypeError: cannot read property 'x' of undefined",
  dateCreated: "2026-07-08T00:00:00Z",
  culprit: "app/handler in process",
  stacktrace: "app/handler.ts:12 in process",
  tags: { environment: "prod" },
};

const project: SentryProject = { id: "9", slug: "backend", name: "Backend" };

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
      getLatestEvent:
        port.getLatestEvent ?? (notCalled("getLatestEvent") as any),
      listEvents: port.listEvents ?? (notCalled("listEvents") as any),
      addComment: port.addComment ?? (notCalled("addComment") as any),
      listProjects: port.listProjects ?? (notCalled("listProjects") as any),
    },
  };
}

describe("listNewErrorsImpl", () => {
  it("passes project/query/limit to the port and returns the DTOs unchanged", async () => {
    const listIssues = vi.fn(async () => [issue]);

    const res = await listNewErrorsImpl(
      fakeCtx(),
      { project: "backend", query: "is:unresolved", limit: 25 },
      fakeDeps({ listIssues }),
    );

    expect(listIssues).toHaveBeenCalledWith("backend", "is:unresolved", 25);
    expect(res).toEqual([issue]);
  });

  it("forwards undefined query/limit when omitted", async () => {
    const listIssues = vi.fn(async () => []);

    await listNewErrorsImpl(fakeCtx(), { project: "backend" }, fakeDeps({ listIssues }));

    expect(listIssues).toHaveBeenCalledWith("backend", undefined, undefined);
  });
});

describe("getIssueImpl", () => {
  it("delegates to the port by issueId", async () => {
    const getIssue = vi.fn(async () => issue);

    const res = await getIssueImpl(fakeCtx(), { issueId: "1234" }, fakeDeps({ getIssue }));

    expect(getIssue).toHaveBeenCalledWith("1234");
    expect(res).toEqual(issue);
  });
});

describe("resolveIssueImpl", () => {
  it("patches status to resolved and echoes the resulting status", async () => {
    const updateIssue = vi.fn(async () => ({ ...issue, status: "resolved" }));

    const res = await resolveIssueImpl(
      fakeCtx(),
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
      fakeCtx(),
      { issueId: "1234", assignee: "user:99" },
      fakeDeps({ updateIssue }),
    );

    expect(updateIssue).toHaveBeenCalledWith("1234", { assignedTo: "user:99" });
    expect(res).toEqual({ issueId: "1234", assignee: "user:99" });
  });
});

describe("getLatestEventImpl", () => {
  it("delegates to the port by issueId and returns the event DTO", async () => {
    const getLatestEvent = vi.fn(async () => event);

    const res = await getLatestEventImpl(
      fakeCtx(),
      { issueId: "1234" },
      fakeDeps({ getLatestEvent }),
    );

    expect(getLatestEvent).toHaveBeenCalledWith("1234");
    expect(res).toEqual(event);
  });
});

describe("ignoreIssueImpl", () => {
  it("patches status to ignored and returns the issue DTO", async () => {
    const updateIssue = vi.fn(async () => ({ ...issue, status: "ignored" }));

    const res = await ignoreIssueImpl(
      fakeCtx(),
      { issueId: "1234" },
      fakeDeps({ updateIssue }),
    );

    expect(updateIssue).toHaveBeenCalledWith("1234", { status: "ignored" });
    expect(res).toEqual({ ...issue, status: "ignored" });
  });
});

describe("addCommentImpl", () => {
  it("posts the comment text and returns the note id", async () => {
    const addComment = vi.fn(async () => ({ id: "note-1" }));

    const res = await addCommentImpl(
      fakeCtx(),
      { issueId: "1234", text: "looking into it" },
      fakeDeps({ addComment }),
    );

    expect(addComment).toHaveBeenCalledWith("1234", "looking into it");
    expect(res).toEqual({ id: "note-1" });
  });
});

describe("listEventsImpl", () => {
  it("passes issueId/limit to the port and returns the DTOs unchanged", async () => {
    const listEvents = vi.fn(async () => [event]);

    const res = await listEventsImpl(
      fakeCtx(),
      { issueId: "1234", limit: 10 },
      fakeDeps({ listEvents }),
    );

    expect(listEvents).toHaveBeenCalledWith("1234", 10);
    expect(res).toEqual([event]);
  });

  it("forwards undefined limit when omitted", async () => {
    const listEvents = vi.fn(async () => []);

    await listEventsImpl(fakeCtx(), { issueId: "1234" }, fakeDeps({ listEvents }));

    expect(listEvents).toHaveBeenCalledWith("1234", undefined);
  });
});

describe("listProjectsImpl", () => {
  it("delegates to the port and returns the DTOs unchanged", async () => {
    const listProjects = vi.fn(async () => [project]);

    const res = await listProjectsImpl(fakeCtx(), {}, fakeDeps({ listProjects }));

    expect(listProjects).toHaveBeenCalledWith();
    expect(res).toEqual([project]);
  });
});

describe("toSentryEvent", () => {
  it("flattens tags and exception stacktrace frames, mapping eventID -> eventId", () => {
    const res = toSentryEvent({
      id: "abcd",
      eventID: "e".repeat(32),
      message: "boom",
      title: "TypeError",
      dateCreated: "2026-07-08T00:00:00Z",
      culprit: "app/handler in process",
      tags: [
        { key: "environment", value: "prod" },
        { key: "release", value: "1.2.3" },
      ],
      entries: [
        {
          type: "exception",
          data: {
            values: [
              {
                stacktrace: {
                  frames: [
                    { filename: "app/handler.ts", function: "process", lineNo: 12 },
                    { module: "lib.util", function: "helper" },
                  ],
                },
              },
            ],
          },
        },
        { type: "breadcrumbs", data: {} },
      ],
    });

    expect(res).toEqual({
      id: "abcd",
      eventId: "e".repeat(32),
      message: "boom",
      title: "TypeError",
      dateCreated: "2026-07-08T00:00:00Z",
      culprit: "app/handler in process",
      stacktrace: "app/handler.ts:12 in process\nlib.util in helper",
      tags: { environment: "prod", release: "1.2.3" },
    });
  });

  it("defaults missing fields to empty values", () => {
    expect(toSentryEvent({})).toEqual({
      id: "",
      eventId: "",
      message: "",
      title: "",
      dateCreated: "",
      culprit: "",
      stacktrace: "",
      tags: {},
    });
  });
});

describe("toSentryProject", () => {
  it("maps id/slug/name and defaults missing fields", () => {
    expect(toSentryProject({ id: "9", slug: "backend", name: "Backend" })).toEqual(
      project,
    );
    expect(toSentryProject({})).toEqual({ id: "", slug: "", name: "" });
  });
});
