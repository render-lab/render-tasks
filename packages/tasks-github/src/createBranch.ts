import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { CreateBranchInput, CreateBranchResult } from "./types.js";

/**
 * Raw implementation of github.createBranch. Resolves the base branch head
 * (the repository default branch when `from` is omitted) and creates the ref.
 * Convergent: if the branch already exists, returns its current head with
 * `created: false` instead of throwing, so a durable retry never fails on its
 * own earlier success.
 */
export async function createBranchImpl(
  ctx: TaskContext,
  input: CreateBranchInput,
  deps: GitHubDeps = defaultDeps,
): Promise<CreateBranchResult> {
  const from =
    input.from ??
    (await deps.github.getRepository(input.owner, input.repo)).defaultBranch;
  const base = await deps.github.getRef(input.owner, input.repo, from);
  const { created } = await deps.github.createRef(
    input.owner,
    input.repo,
    input.branch,
    base.sha,
  );
  if (created) {
    return { branch: input.branch, sha: base.sha, created };
  }
  const existing = await deps.github.getRef(input.owner, input.repo, input.branch);
  return { branch: input.branch, sha: existing.sha, created };
}

/** Create a branch off a base branch (find-or-create; existing branches are reused). */
export const createBranch = task(
  { name: "github.createBranch", retry: GITHUB_RETRY },
  createBranchImpl,
);
