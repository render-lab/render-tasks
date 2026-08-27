import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { DeleteRepositoryInput, DeleteRepositoryResult } from "./types.js";

/** Raw implementation of github.deleteRepository. */
export async function deleteRepositoryImpl(
  ctx: TaskContext,
  input: DeleteRepositoryInput,
  deps: GitHubDeps = defaultDeps,
): Promise<DeleteRepositoryResult> {
  const { alreadyMissing } = await deps.github.deleteRepository(input.owner, input.repo);
  return {
    owner: input.owner,
    repo: input.repo,
    deleted: true,
    alreadyMissing,
  };
}

/** Delete a repository, treating 404 as already deleted. */
export const deleteRepository = task(
  { name: "github.deleteRepository", retry: GITHUB_RETRY },
  deleteRepositoryImpl,
);
