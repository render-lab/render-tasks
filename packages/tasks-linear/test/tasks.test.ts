import { describe, expect, it, vi } from "vitest";
import { createIssueImpl } from "../src/createIssue.js";
import { moveIssueImpl } from "../src/moveIssue.js";
import { commentOnIssueImpl } from "../src/commentOnIssue.js";
import { listCycleIssuesImpl } from "../src/listCycleIssues.js";
import { linkPRImpl } from "../src/linkPR.js";
import type { LinearPort } from "../src/client.js";
import type { IssueRef } from "../src/types.js";

const ref: IssueRef = {
  id: "iss_1",
  identifier: "ENG-1",
  url: "https://linear.app/x/ENG-1",
  title: "Boom",
};

function port(overrides: Partial<LinearPort> = {}): LinearPort {
  return {
    createIssue: vi.fn(async () => ref),
    moveIssue: vi.fn(async () => ref),
    commentOnIssue: vi.fn(async () => ({
      commentId: "cmt_1",
      issueId: "iss_1",
      url: "https://linear.app/x/ENG-1#comment-cmt_1",
    })),
    listCycleIssues: vi.fn(async () => [ref]),
    linkPR: vi.fn(async () => ({
      issueId: "iss_1",
      attachmentId: "att_1",
      url: "https://github.com/o/r/pull/9",
    })),
    ...overrides,
  };
}

describe("createIssueImpl", () => {
  it("delegates to the port and returns the issue ref DTO", async () => {
    const createIssue = vi.fn(async () => ref);
    const res = await createIssueImpl(
      { teamId: "team_1", title: "Boom" },
      { linear: port({ createIssue }) },
    );
    expect(createIssue).toHaveBeenCalledWith({ teamId: "team_1", title: "Boom" });
    expect(res).toEqual(ref);
  });
});

describe("moveIssueImpl", () => {
  it("delegates to the port and returns the moved issue ref", async () => {
    const moveIssue = vi.fn(async () => ref);
    const res = await moveIssueImpl(
      { issueId: "iss_1", stateId: "state_2" },
      { linear: port({ moveIssue }) },
    );
    expect(moveIssue).toHaveBeenCalledWith({
      issueId: "iss_1",
      stateId: "state_2",
    });
    expect(res).toEqual(ref);
  });
});

describe("commentOnIssueImpl", () => {
  it("delegates to the port and returns the comment result DTO", async () => {
    const result = {
      commentId: "cmt_1",
      issueId: "iss_1",
      url: "https://linear.app/x/ENG-1#comment-cmt_1",
    };
    const commentOnIssue = vi.fn(async () => result);
    const res = await commentOnIssueImpl(
      { issueId: "iss_1", body: "hello" },
      { linear: port({ commentOnIssue }) },
    );
    expect(commentOnIssue).toHaveBeenCalledWith({
      issueId: "iss_1",
      body: "hello",
    });
    expect(res).toEqual(result);
  });
});

describe("listCycleIssuesImpl", () => {
  it("delegates to the port and returns an array of issue refs", async () => {
    const listCycleIssues = vi.fn(async () => [ref]);
    const res = await listCycleIssuesImpl(
      { teamId: "team_1" },
      { linear: port({ listCycleIssues }) },
    );
    expect(listCycleIssues).toHaveBeenCalledWith({ teamId: "team_1" });
    expect(res).toEqual([ref]);
  });
});

describe("linkPRImpl", () => {
  it("delegates to the port and returns the link result DTO", async () => {
    const result = {
      issueId: "iss_1",
      attachmentId: "att_1",
      url: "https://github.com/o/r/pull/9",
    };
    const linkPR = vi.fn(async () => result);
    const res = await linkPRImpl(
      { issueId: "iss_1", prUrl: "https://github.com/o/r/pull/9", title: "Fix" },
      { linear: port({ linkPR }) },
    );
    expect(linkPR).toHaveBeenCalledWith({
      issueId: "iss_1",
      prUrl: "https://github.com/o/r/pull/9",
      title: "Fix",
    });
    expect(res).toEqual(result);
  });
});
