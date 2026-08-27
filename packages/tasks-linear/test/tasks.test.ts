import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createIssueImpl } from "../src/createIssue.js";
import { moveIssueImpl } from "../src/moveIssue.js";
import { commentOnIssueImpl } from "../src/commentOnIssue.js";
import { listCycleIssuesImpl } from "../src/listCycleIssues.js";
import { linkPRImpl } from "../src/linkPR.js";
import { getIssueImpl } from "../src/getIssue.js";
import { searchIssuesImpl } from "../src/searchIssues.js";
import { assignIssueImpl } from "../src/assignIssue.js";
import { setPriorityImpl } from "../src/setPriority.js";
import { addLabelImpl } from "../src/addLabel.js";
import { listTeamsImpl } from "../src/listTeams.js";
import { createProjectImpl } from "../src/createProject.js";
import type { LinearPort } from "../src/client.js";
import type { IssueDetail, IssueRef, ProjectRef, TeamRef } from "../src/types.js";

const ref: IssueRef = {
  id: "iss_1",
  identifier: "ENG-1",
  url: "https://linear.app/x/ENG-1",
  title: "Boom",
};

const detail: IssueDetail = {
  ...ref,
  state: "In Progress",
  assignee: "Sam",
  priority: 2,
};

const team: TeamRef = { id: "team_1", key: "ENG", name: "Engineering" };

const project: ProjectRef = {
  id: "proj_1",
  name: "Q3 Launch",
  url: "https://linear.app/x/project/proj_1",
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
    getIssue: vi.fn(async () => detail),
    searchIssues: vi.fn(async () => [detail]),
    assignIssue: vi.fn(async () => detail),
    setPriority: vi.fn(async () => detail),
    addLabel: vi.fn(async () => detail),
    listTeams: vi.fn(async () => [team]),
    createProject: vi.fn(async () => project),
    ...overrides,
  };
}

describe("createIssueImpl", () => {
  it("delegates to the port and returns the issue ref DTO", async () => {
    const createIssue = vi.fn(async () => ref);
    const res = await createIssueImpl(
      fakeCtx(),
      { teamId: "team_1", title: "Boom" },
      { linear: port({ createIssue }) },
    );
    expect(createIssue).toHaveBeenCalledWith({ teamId: "team_1", title: "Boom" });
    expect(res).toEqual(ref);
  });

  it("passes projectId and stateId through to the port", async () => {
    const createIssue = vi.fn(async () => ref);
    await createIssueImpl(
      fakeCtx(),
      { teamId: "team_1", title: "Boom", projectId: "proj_1", stateId: "state_1" },
      { linear: port({ createIssue }) },
    );
    expect(createIssue).toHaveBeenCalledWith({
      teamId: "team_1",
      title: "Boom",
      projectId: "proj_1",
      stateId: "state_1",
    });
  });
});

describe("moveIssueImpl", () => {
  it("delegates to the port and returns the moved issue ref", async () => {
    const moveIssue = vi.fn(async () => ref);
    const res = await moveIssueImpl(
      fakeCtx(),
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
      fakeCtx(),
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
      fakeCtx(),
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
      fakeCtx(),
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

describe("getIssueImpl", () => {
  it("delegates to the port and returns the issue detail DTO", async () => {
    const getIssue = vi.fn(async () => detail);
    const res = await getIssueImpl(
      fakeCtx(),
      { id: "ENG-1" },
      { linear: port({ getIssue }) },
    );
    expect(getIssue).toHaveBeenCalledWith({ id: "ENG-1" });
    expect(res).toEqual(detail);
  });
});

describe("searchIssuesImpl", () => {
  it("delegates to the port and returns an array of issue detail DTOs", async () => {
    const searchIssues = vi.fn(async () => [detail]);
    const res = await searchIssuesImpl(
      fakeCtx(),
      { query: "boom", teamId: "team_1", limit: 10 },
      { linear: port({ searchIssues }) },
    );
    expect(searchIssues).toHaveBeenCalledWith({
      query: "boom",
      teamId: "team_1",
      limit: 10,
    });
    expect(res).toEqual([detail]);
  });
});

describe("assignIssueImpl", () => {
  it("delegates to the port and returns the assigned issue DTO", async () => {
    const assignIssue = vi.fn(async () => detail);
    const res = await assignIssueImpl(
      fakeCtx(),
      { issueId: "iss_1", assigneeId: "usr_9" },
      { linear: port({ assignIssue }) },
    );
    expect(assignIssue).toHaveBeenCalledWith({
      issueId: "iss_1",
      assigneeId: "usr_9",
    });
    expect(res).toEqual(detail);
  });
});

describe("setPriorityImpl", () => {
  it("delegates to the port and returns the updated issue DTO", async () => {
    const setPriority = vi.fn(async () => detail);
    const res = await setPriorityImpl(
      fakeCtx(),
      { issueId: "iss_1", priority: 1 },
      { linear: port({ setPriority }) },
    );
    expect(setPriority).toHaveBeenCalledWith({ issueId: "iss_1", priority: 1 });
    expect(res).toEqual(detail);
  });
});

describe("addLabelImpl", () => {
  it("delegates to the port and returns the labeled issue DTO", async () => {
    const addLabel = vi.fn(async () => detail);
    const res = await addLabelImpl(
      fakeCtx(),
      { issueId: "iss_1", labelId: "lab_c" },
      { linear: port({ addLabel }) },
    );
    expect(addLabel).toHaveBeenCalledWith({
      issueId: "iss_1",
      labelId: "lab_c",
    });
    expect(res).toEqual(detail);
  });
});

describe("listTeamsImpl", () => {
  it("delegates to the port and returns an array of team refs", async () => {
    const listTeams = vi.fn(async () => [team]);
    const res = await listTeamsImpl(
      fakeCtx(),
      { limit: 25 },
      { linear: port({ listTeams }) },
    );
    expect(listTeams).toHaveBeenCalledWith({ limit: 25 });
    expect(res).toEqual([team]);
  });

  it("defaults to an empty input when called with no arguments", async () => {
    const listTeams = vi.fn(async () => [team]);
    const res = await listTeamsImpl(fakeCtx(), undefined, { linear: port({ listTeams }) });
    expect(listTeams).toHaveBeenCalledWith({});
    expect(res).toEqual([team]);
  });
});

describe("createProjectImpl", () => {
  it("delegates to the port and returns the project ref DTO", async () => {
    const createProject = vi.fn(async () => project);
    const res = await createProjectImpl(
      fakeCtx(),
      { name: "Q3 Launch", teamIds: ["team_1"], description: "Ship it" },
      { linear: port({ createProject }) },
    );
    expect(createProject).toHaveBeenCalledWith({
      name: "Q3 Launch",
      teamIds: ["team_1"],
      description: "Ship it",
    });
    expect(res).toEqual(project);
  });
});
