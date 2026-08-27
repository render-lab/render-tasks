import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { DeleteBranchInput, DeleteBranchResult } from "./types.js";

/**
 * Raw implementation of github.deleteBranch. Convergent: a branch that is
 * already gone is returned as `alreadyMissing: true` with `deleted: true`,
 * so retries and re-runs never fail on their own earlier success.
 */
export async function deleteBranchImpl(
  ctx: TaskContext,
  input: DeleteBranchInput,
  deps: GitHubDeps = defaultDeps,
): Promise<DeleteBranchResult> {
  const { alreadyMissing } = await deps.github.deleteRef(
    input.owner,
    input.repo,
    input.branch,
  );
  return { branch: input.branch, deleted: true, alreadyMissing };
}

/** Delete a branch (convergent; an already-missing branch is success). */
export const deleteBranch = task(
  { name: "github.deleteBranch", retry: GITHUB_RETRY },
  deleteBranchImpl,
);
