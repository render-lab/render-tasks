import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { applyLabelsImpl } from "../src/applyLabels.js";
import { listNewIssuesImpl } from "../src/listNewIssues.js";
import { openPRImpl } from "../src/openPR.js";
import { reviewPRImpl } from "../src/reviewPR.js";
import { mergeWhenGreenImpl } from "../src/mergeWhenGreen.js";
import { dispatchWorkflowImpl } from "../src/dispatchWorkflow.js";
import { searchCodeImpl } from "../src/searchCode.js";
import { createIssueImpl } from "../src/createIssue.js";
import { getIssueImpl } from "../src/getIssue.js";
import { commentOnIssueImpl } from "../src/commentOnIssue.js";
import { updateIssueImpl } from "../src/updateIssue.js";
import { getPRImpl } from "../src/getPR.js";
import { getFileContentsImpl } from "../src/getFileContents.js";
import { commitFileImpl } from "../src/commitFile.js";
import { getRepositoryImpl } from "../src/getRepository.js";
import { ensureOrganizationRepositoryImpl } from "../src/ensureOrganizationRepository.js";
import { updateRepositoryImpl } from "../src/updateRepository.js";
import { deleteRepositoryImpl } from "../src/deleteRepository.js";
import { listOrganizationRepositoriesImpl } from "../src/listOrganizationRepositories.js";
import { getBranchImpl } from "../src/getBranch.js";
import { createBranchImpl } from "../src/createBranch.js";
import { deleteBranchImpl } from "../src/deleteBranch.js";
import { listPRsImpl } from "../src/listPRs.js";
import { commitFilesImpl } from "../src/commitFiles.js";
import type { GitHubPort } from "../src/client.js";
import type { BranchDTO, IssueDTO, RepositoryDTO } from "../src/types.js";

const issue: IssueDTO = {
  number: 1,
  title: "t",
  body: "b",
  url: "u",
  labels: [],
  createdAt: "c",
  author: null,
};

const repository: RepositoryDTO = {
  id: 1,
  nodeId: "R_1",
  owner: "o",
  name: "r",
  fullName: "o/r",
  htmlUrl: "https://github.com/o/r",
  cloneUrl: "https://github.com/o/r.git",
  sshUrl: "git@github.com:o/r.git",
  defaultBranch: "main",
  visibility: "private",
  isTemplate: false,
  archived: false,
  disabled: false,
  createdAt: "2026-07-01T00:00:00Z",
  updatedAt: "2026-07-01T00:00:00Z",
  pushedAt: null,
  stars: 0,
  forks: 0,
  isFork: false,
  language: null,
  topics: [],
  openIssues: 0,
};

/** Full GitHubPort with vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<GitHubPort> = {}): GitHubPort {
  return {
    listIssues: vi.fn(async () => []),
    addLabels: vi.fn(async () => {}),
    openPR: vi.fn(async () => ({
      number: 0,
      title: "",
      url: "",
      state: "open",
      merged: false,
      mergedAt: null,
      author: null,
      head: "",
      base: "",
    })),
    reviewPR: vi.fn(async () => ({ number: 0, reviewId: 0, event: "COMMENT" })),
    getPRChecksState: vi.fn(async () => ({ state: "green" as const, sha: "checked" })),
    mergePR: vi.fn(async () => ({ number: 0, merged: true, state: "closed" })),
    dispatchWorkflow: vi.fn(async () => ({
      workflowId: "",
      ref: "",
      dispatched: true,
    })),
    searchCode: vi.fn(async () => []),
    searchRepositories: vi.fn(async () => []),
    createIssue: vi.fn(async () => issue),
    getIssue: vi.fn(async () => issue),
    commentOnIssue: vi.fn(async () => ({ id: 0, url: "" })),
    updateIssue: vi.fn(async () => issue),
    getPR: vi.fn(async () => ({
      number: 0,
      title: "",
      url: "",
      state: "open",
      merged: false,
      mergeable: null,
      draft: false,
      head: "",
      base: "",
      author: null,
      mergedAt: null,
      mergedBy: null,
      additions: 0,
      deletions: 0,
      comments: 0,
    })),
    getFileContents: vi.fn(async () => ({
      path: "",
      content: "",
      sha: "",
      encoding: "utf-8",
    })),
    commitFile: vi.fn(async () => ({
      commitSha: "",
      contentSha: "",
      path: "",
    })),
    getRepository: vi.fn(async () => repository),
    createOrganizationRepository: vi.fn(async () => repository),
    updateRepository: vi.fn(async () => repository),
    deleteRepository: vi.fn(async () => ({ alreadyMissing: false })),
    listOrganizationRepositories: vi.fn(async () => ({
      repositories: [],
      nextPage: null,
    })),
    getBranch: vi.fn(async () => ({
      name: "main",
      commitSha: "head",
      protected: false,
    })),
    getRef: vi.fn(async () => ({ sha: "head", treeSha: "tree" })),
    createRef: vi.fn(async () => ({ created: true })),
    deleteRef: vi.fn(async () => ({ alreadyMissing: false })),
    listPRs: vi.fn(async () => []),
    createBlob: vi.fn(async () => ({ sha: "blob" })),
    createTree: vi.fn(async () => ({ sha: "tree2" })),
    createCommit: vi.fn(async () => ({ sha: "commit" })),
    updateRef: vi.fn(async () => {}),
    listTree: vi.fn(async () => ({ paths: [], truncated: false })),
    ...overrides,
  };
}

describe("listNewIssuesImpl", () => {
  it("parses the repo and delegates to the port with the default limit", async () => {
    const listIssues = vi.fn(async () => [issue]);
    const github = stubPort({ listIssues });

    const res = await listNewIssuesImpl(
      fakeCtx(),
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
      fakeCtx(),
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
      title: "Add thing",
      url: "https://github.com/o/r/pull/12",
      state: "open",
      merged: false,
      mergedAt: null,
      author: "octocat",
      head: "feature",
      base: "main",
    };
    const openPR = vi.fn(async () => dto);
    const github = stubPort({ openPR });

    const res = await openPRImpl(
      fakeCtx(),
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
      fakeCtx(),
      { repo: "o/r", number: 7, event: "APPROVE", body: "lgtm" },
      { github },
    );

    expect(reviewPR).toHaveBeenCalledWith("o", "r", 7, "APPROVE", "lgtm", undefined);
    expect(res).toEqual({ number: 7, reviewId: 99, event: "APPROVE" });
  });

  it("forwards inline comments to the port", async () => {
    const reviewPR = vi.fn(async () => ({ number: 7, reviewId: 99, event: "COMMENT" }));
    const comments = [{ path: "content/a.md", position: 3, body: "check this claim" }];

    await reviewPRImpl(
      fakeCtx(),
      { repo: "o/r", number: 7, event: "COMMENT", body: "summary", comments },
      { github: stubPort({ reviewPR }) },
    );

    expect(reviewPR).toHaveBeenCalledWith("o", "r", 7, "COMMENT", "summary", comments);
  });
});

describe("mergeWhenGreenImpl", () => {
  it("throws (to trigger durable retry) while checks are pending", async () => {
    const port = stubPort({
      getPRChecksState: async () => ({ state: "pending", sha: "checked" }),
      mergePR: vi.fn(),
    });
    await expect(
      mergeWhenGreenImpl(fakeCtx(), { repo: "o/r", number: 7 }, { github: port }),
    ).rejects.toThrow(/pending/i);
    expect(port.mergePR).not.toHaveBeenCalled();
  });
  it("merges when checks are green", async () => {
    const port = {
      getPRChecksState: vi.fn(async () => ({ state: "green" as const, sha: "checked" })),
      mergePR: vi.fn(async () => ({ number: 7, merged: true, state: "closed", sha: "abc" })),
    } as any;
    const res = await mergeWhenGreenImpl(fakeCtx(), { repo: "o/r", number: 7 }, { github: port });
    expect(res).toEqual({ number: 7, merged: true, state: "closed", sha: "abc" });
  });
  it("throws on failing checks so a human is alerted (no silent merge)", async () => {
    const port = stubPort({
      getPRChecksState: async () => ({ state: "failing", sha: "checked" }),
      mergePR: vi.fn(),
    });
    await expect(
      mergeWhenGreenImpl(fakeCtx(), { repo: "o/r", number: 7 }, { github: port }),
    ).rejects.toThrow(/failing/i);
  });
  it("defaults the merge method to 'merge'", async () => {
    const mergePR = vi.fn(async () => ({ number: 7, merged: true, state: "closed" }));
    const github = stubPort({ mergePR });
    await mergeWhenGreenImpl(fakeCtx(), { repo: "o/r", number: 7 }, { github });
    expect(mergePR).toHaveBeenCalledWith("o", "r", 7, "merge", "checked");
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
      fakeCtx(),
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

    const res = await searchCodeImpl(fakeCtx(), { query: "TODO" }, { github });

    expect(searchCode).toHaveBeenCalledWith("TODO", 30);
    expect(res).toEqual([hit]);
  });
});

describe("createIssueImpl", () => {
  it("parses the repo and forwards title/body/labels/assignees, returning the DTO", async () => {
    const created: IssueDTO = { ...issue, number: 5, title: "New bug" };
    const createIssue = vi.fn(async () => created);
    const github = stubPort({ createIssue });

    const res = await createIssueImpl(
      fakeCtx(),
      { repo: "o/r", title: "New bug", body: "steps", labels: ["bug"], assignees: ["alice"] },
      { github },
    );

    expect(createIssue).toHaveBeenCalledWith("o", "r", {
      title: "New bug",
      body: "steps",
      labels: ["bug"],
      assignees: ["alice"],
    });
    expect(res).toEqual(created);
  });
});

describe("getIssueImpl", () => {
  it("delegates the issue number to the port and returns the DTO", async () => {
    const fetched: IssueDTO = { ...issue, number: 9 };
    const getIssue = vi.fn(async () => fetched);
    const github = stubPort({ getIssue });

    const res = await getIssueImpl(fakeCtx(), { repo: "o/r", number: 9 }, { github });

    expect(getIssue).toHaveBeenCalledWith("o", "r", 9);
    expect(res).toEqual(fetched);
  });
});

describe("commentOnIssueImpl", () => {
  it("delegates the comment body and returns the comment result", async () => {
    const result = { id: 123, url: "https://github.com/o/r/issues/9#issuecomment-123" };
    const commentOnIssue = vi.fn(async () => result);
    const github = stubPort({ commentOnIssue });

    const res = await commentOnIssueImpl(
      fakeCtx(),
      { repo: "o/r", number: 9, body: "on it" },
      { github },
    );

    expect(commentOnIssue).toHaveBeenCalledWith("o", "r", 9, "on it");
    expect(res).toEqual(result);
  });
});

describe("updateIssueImpl", () => {
  it("forwards only-the-provided patch fields and returns the DTO", async () => {
    const updated: IssueDTO = { ...issue, number: 9, body: "edited" };
    const updateIssue = vi.fn(async () => updated);
    const github = stubPort({ updateIssue });

    const res = await updateIssueImpl(
      fakeCtx(),
      { repo: "o/r", number: 9, state: "closed", body: "edited", labels: ["done"] },
      { github },
    );

    expect(updateIssue).toHaveBeenCalledWith("o", "r", 9, {
      state: "closed",
      body: "edited",
      assignees: undefined,
      labels: ["done"],
    });
    expect(res).toEqual(updated);
  });
});

describe("getPRImpl", () => {
  it("delegates the PR number and returns the detail DTO", async () => {
    const dto = {
      number: 12,
      title: "Add feature",
      url: "https://github.com/o/r/pull/12",
      state: "open",
      merged: false,
      mergeable: true,
      draft: false,
      head: "feature",
      base: "main",
      author: "octocat",
      mergedAt: null,
      mergedBy: null,
      additions: 10,
      deletions: 2,
      comments: 1,
    };
    const getPR = vi.fn(async () => dto);
    const github = stubPort({ getPR });

    const res = await getPRImpl(fakeCtx(), { repo: "o/r", number: 12 }, { github });

    expect(getPR).toHaveBeenCalledWith("o", "r", 12);
    expect(res).toEqual(dto);
  });
});

describe("getFileContentsImpl", () => {
  it("delegates path and ref to the port and returns the file DTO", async () => {
    const dto = { path: "README.md", content: "# Hi", sha: "abc", encoding: "utf-8" };
    const getFileContents = vi.fn(async () => dto);
    const github = stubPort({ getFileContents });

    const res = await getFileContentsImpl(
      fakeCtx(),
      { repo: "o/r", path: "README.md", ref: "main" },
      { github },
    );

    expect(getFileContents).toHaveBeenCalledWith("o", "r", "README.md", "main");
    expect(res).toEqual(dto);
  });

  it("passes an undefined ref through when omitted", async () => {
    const getFileContents = vi.fn(async () => ({
      path: "a.txt",
      content: "x",
      sha: "s",
      encoding: "utf-8",
    }));
    const github = stubPort({ getFileContents });

    await getFileContentsImpl(fakeCtx(), { repo: "o/r", path: "a.txt" }, { github });

    expect(getFileContents).toHaveBeenCalledWith("o", "r", "a.txt", undefined);
  });
});

describe("commitFileImpl", () => {
  it("forwards path/content/message/branch/sha and returns the commit result", async () => {
    const result = { commitSha: "c1", contentSha: "b1", path: "docs/x.md" };
    const commitFile = vi.fn(async () => result);
    const github = stubPort({ commitFile });

    const res = await commitFileImpl(
      fakeCtx(),
      {
        repo: "o/r",
        path: "docs/x.md",
        content: "hello",
        message: "add x",
        branch: "main",
        sha: "old",
      },
      { github },
    );

    expect(commitFile).toHaveBeenCalledWith("o", "r", {
      path: "docs/x.md",
      content: "hello",
      message: "add x",
      branch: "main",
      sha: "old",
    });
    expect(res).toEqual(result);
  });
});

describe("getRepositoryImpl", () => {
  it("delegates exact owner and repo and returns the repository DTO", async () => {
    const getRepository = vi.fn(async () => repository);
    const res = await getRepositoryImpl(fakeCtx(), { owner: "o", repo: "r" }, { github: stubPort({ getRepository }) });
    expect(getRepository).toHaveBeenCalledWith("o", "r");
    expect(res).toEqual({ repository });
  });
});

describe("ensureOrganizationRepositoryImpl", () => {
  it("returns a compatible existing repository", async () => {
    const getRepository = vi.fn(async () => repository);
    const createOrganizationRepository = vi.fn(async () => repository);
    const res = await ensureOrganizationRepositoryImpl(
      fakeCtx(),
      { org: "o", name: "r", visibility: "private", isTemplate: false },
      { github: stubPort({ getRepository, createOrganizationRepository }) },
    );
    expect(createOrganizationRepository).not.toHaveBeenCalled();
    expect(res).toEqual({ repository, created: false });
  });

  it("creates a missing repository", async () => {
    const missing = Object.assign(new Error("missing"), { status: 404 });
    const getRepository = vi.fn(async () => {
      throw missing;
    });
    const createOrganizationRepository = vi.fn(async () => repository);
    const res = await ensureOrganizationRepositoryImpl(
      fakeCtx(),
      { org: "o", name: "r", description: "repo", visibility: "private" },
      { github: stubPort({ getRepository, createOrganizationRepository }) },
    );
    expect(createOrganizationRepository).toHaveBeenCalledWith("o", {
      name: "r",
      description: "repo",
      homepage: undefined,
      visibility: "private",
      hasIssues: undefined,
      hasProjects: undefined,
      hasWiki: undefined,
      hasDiscussions: undefined,
      isTemplate: undefined,
      autoInit: undefined,
      gitignoreTemplate: undefined,
      licenseTemplate: undefined,
    });
    expect(res).toEqual({ repository, created: true });
  });

  it("rejects an incompatible existing repository", async () => {
    await expect(
      ensureOrganizationRepositoryImpl(
        fakeCtx(),
        { org: "o", name: "r", visibility: "public" },
        { github: stubPort({ getRepository: vi.fn(async () => repository) }) },
      ),
    ).rejects.toThrow(/incompatible/);
  });
});

describe("updateRepositoryImpl", () => {
  it("forwards update fields and returns the updated repository", async () => {
    const updated = { ...repository, defaultBranch: "stable", isTemplate: true };
    const updateRepository = vi.fn(async () => updated);
    const res = await updateRepositoryImpl(
      fakeCtx(),
      { owner: "o", repo: "r", defaultBranch: "stable", isTemplate: true, archived: true },
      { github: stubPort({ updateRepository }) },
    );
    expect(updateRepository).toHaveBeenCalledWith("o", "r", {
      name: undefined,
      description: undefined,
      homepage: undefined,
      visibility: undefined,
      defaultBranch: "stable",
      hasIssues: undefined,
      hasProjects: undefined,
      hasWiki: undefined,
      hasDiscussions: undefined,
      isTemplate: true,
      archived: true,
    });
    expect(res).toEqual({ repository: updated });
  });
});

describe("deleteRepositoryImpl", () => {
  it("treats a missing repository as already deleted", async () => {
    const deleteRepository = vi.fn(async () => ({ alreadyMissing: true }));
    const res = await deleteRepositoryImpl(
      fakeCtx(),
      { owner: "o", repo: "r" },
      { github: stubPort({ deleteRepository }) },
    );
    expect(res).toEqual({ owner: "o", repo: "r", deleted: true, alreadyMissing: true });
  });
});

describe("listOrganizationRepositoriesImpl", () => {
  it("delegates pagination options and returns repositories", async () => {
    const listOrganizationRepositories = vi.fn(async () => ({
      repositories: [repository],
      nextPage: 3,
    }));
    const res = await listOrganizationRepositoriesImpl(
      fakeCtx(),
      { org: "o", type: "private", startPage: 2, pageSize: 10, limit: 10, namePrefix: "r" },
      { github: stubPort({ listOrganizationRepositories }) },
    );
    expect(listOrganizationRepositories).toHaveBeenCalledWith("o", {
      type: "private",
      sort: undefined,
      direction: undefined,
      pageSize: 10,
      startPage: 2,
      limit: 10,
      namePrefix: "r",
    });
    expect(res).toEqual({ repositories: [repository], nextPage: 3 });
  });
});

describe("getBranchImpl", () => {
  it("returns branch head metadata", async () => {
    const branch: BranchDTO = { name: "main", commitSha: "abc", protected: true };
    const getBranch = vi.fn(async () => branch);
    const res = await getBranchImpl(
      fakeCtx(),
      { owner: "o", repo: "r", branch: "main" },
      { github: stubPort({ getBranch }) },
    );
    expect(getBranch).toHaveBeenCalledWith("o", "r", "main");
    expect(res).toEqual({ branch });
  });
});

describe("createBranchImpl", () => {
  it("creates the branch off the given base head", async () => {
    const getRef = vi.fn(async () => ({ sha: "base-head", treeSha: "t" }));
    const createRef = vi.fn(async () => ({ created: true }));
    const github = stubPort({ getRef, createRef });

    const res = await createBranchImpl(
      fakeCtx(),
      { owner: "o", repo: "r", branch: "topic", from: "main" },
      { github },
    );

    expect(getRef).toHaveBeenCalledWith("o", "r", "main");
    expect(createRef).toHaveBeenCalledWith("o", "r", "topic", "base-head");
    expect(res).toEqual({ branch: "topic", sha: "base-head", created: true });
  });

  it("defaults the base to the repository default branch", async () => {
    const getRepository = vi.fn(async () => repository); // defaultBranch: "main"
    const getRef = vi.fn(async () => ({ sha: "base-head", treeSha: "t" }));
    const github = stubPort({ getRepository, getRef });

    await createBranchImpl(fakeCtx(), { owner: "o", repo: "r", branch: "topic" }, { github });

    expect(getRepository).toHaveBeenCalledWith("o", "r");
    expect(getRef).toHaveBeenCalledWith("o", "r", "main");
  });

  it("converges on an existing branch, returning its current head", async () => {
    const getRef = vi
      .fn()
      .mockResolvedValueOnce({ sha: "base-head", treeSha: "t" })
      .mockResolvedValueOnce({ sha: "existing-head", treeSha: "t2" });
    const createRef = vi.fn(async () => ({ created: false }));
    const github = stubPort({ getRef, createRef });

    const res = await createBranchImpl(
      fakeCtx(),
      { owner: "o", repo: "r", branch: "topic", from: "main" },
      { github },
    );

    expect(getRef).toHaveBeenLastCalledWith("o", "r", "topic");
    expect(res).toEqual({ branch: "topic", sha: "existing-head", created: false });
  });
});

describe("deleteBranchImpl", () => {
  it("deletes the ref and reports convergent no-ops", async () => {
    const deleteRef = vi.fn(async () => ({ alreadyMissing: false }));
    const res = await deleteBranchImpl(
      fakeCtx(),
      { owner: "o", repo: "r", branch: "topic" },
      { github: stubPort({ deleteRef }) },
    );
    expect(deleteRef).toHaveBeenCalledWith("o", "r", "topic");
    expect(res).toEqual({ branch: "topic", deleted: true, alreadyMissing: false });

    const gone = await deleteBranchImpl(
      fakeCtx(),
      { owner: "o", repo: "r", branch: "topic" },
      { github: stubPort({ deleteRef: vi.fn(async () => ({ alreadyMissing: true })) }) },
    );
    expect(gone.alreadyMissing).toBe(true);
  });
});

describe("listPRsImpl", () => {
  it("parses the repo and forwards the filters", async () => {
    const listPRs = vi.fn(async () => [
      {
        number: 7,
        title: "Topic",
        url: "u",
        state: "open",
        merged: false,
        mergedAt: null,
        author: "octocat",
        head: "topic",
        base: "main",
      },
    ]);
    const res = await listPRsImpl(
      fakeCtx(),
      { repo: "o/r", head: "topic", state: "open" },
      { github: stubPort({ listPRs }) },
    );
    expect(listPRs).toHaveBeenCalledWith("o", "r", {
      head: "topic",
      base: undefined,
      state: "open",
      limit: undefined,
    });
    expect(res[0]!.number).toBe(7);
  });
});

describe("commitFilesImpl", () => {
  it("commits multiple files through the Git Data API", async () => {
    const getRef = vi.fn(async () => ({ sha: "head", treeSha: "base-tree" }));
    const createBlob = vi
      .fn()
      .mockResolvedValueOnce({ sha: "blob-1" })
      .mockResolvedValueOnce({ sha: "blob-2" });
    const createTree = vi.fn(async () => ({ sha: "tree-new" }));
    const createCommit = vi.fn(async () => ({ sha: "commit-new" }));
    const updateRef = vi.fn(async () => {});
    const github = stubPort({ getRef, createBlob, createTree, createCommit, updateRef });

    const res = await commitFilesImpl(
      fakeCtx(),
      {
        owner: "o",
        repo: "r",
        branch: "main",
        message: "add files",
        expectedHeadSha: "head",
        files: [
          { path: "README.md", content: "hello" },
          { path: "bin/run.sh", content: "echo hi", mode: "100755" },
        ],
      },
      { github },
    );

    expect(createBlob).toHaveBeenCalledTimes(2);
    expect(createTree).toHaveBeenCalledWith("o", "r", {
      baseTree: "base-tree",
      tree: [
        { path: "README.md", mode: "100644", type: "blob", sha: "blob-1" },
        { path: "bin/run.sh", mode: "100755", type: "blob", sha: "blob-2" },
      ],
    });
    expect(createCommit).toHaveBeenCalledWith("o", "r", {
      message: "add files",
      treeSha: "tree-new",
      parentSha: "head",
    });
    expect(updateRef).toHaveBeenCalledWith("o", "r", "main", "commit-new");
    expect(res).toEqual({
      commitSha: "commit-new",
      treeSha: "tree-new",
      branch: "main",
      fileCount: 2,
    });
  });

  it("rejects duplicate paths and unexpected heads", async () => {
    await expect(
      commitFilesImpl(fakeCtx(), {
        owner: "o",
        repo: "r",
        branch: "main",
        message: "dup",
        files: [
          { path: "a.txt", content: "a" },
          { path: "a.txt", content: "b" },
        ],
      }),
    ).rejects.toThrow(/duplicate/i);
    await expect(
      commitFilesImpl(
        fakeCtx(),
        {
          owner: "o",
          repo: "r",
          branch: "main",
          message: "guard",
          expectedHeadSha: "expected",
          files: [{ path: "a.txt", content: "a" }],
        },
        { github: stubPort({ getRef: vi.fn(async () => ({ sha: "actual", treeSha: "tree" })) }) },
      ),
    ).rejects.toThrow(/expected head/i);
  });

  it("rejects oversized input without allocating a payload-sized byte array", async () => {
    const originalUint8Array = globalThis.Uint8Array;
    const uint8Array = vi.fn(function (
      this: Uint8Array,
      length: number,
    ) {
      return new originalUint8Array(length);
    });
    globalThis.Uint8Array = uint8Array as unknown as Uint8ArrayConstructor;
    try {
      await expect(
        commitFilesImpl(fakeCtx(), {
          owner: "o",
          repo: "r",
          branch: "main",
          message: "oversized",
          files: [{ path: "big.txt", content: "x".repeat(3_500_001) }],
        }),
      ).rejects.toThrow(/above the maxBytes limit/);
      expect(uint8Array).not.toHaveBeenCalledWith(3_500_001);
    } finally {
      globalThis.Uint8Array = originalUint8Array;
    }
  });
});
