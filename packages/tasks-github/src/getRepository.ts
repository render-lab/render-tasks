import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { GetRepositoryInput, GetRepositoryResult } from "./types.js";

/** Raw implementation of github.getRepository. */
export async function getRepositoryImpl(
  ctx: TaskContext,
  input: GetRepositoryInput,
  deps: GitHubDeps = defaultDeps,
): Promise<GetRepositoryResult> {
  return { repository: await deps.github.getRepository(input.owner, input.repo) };
}

/** Fetch one GitHub repository as a RepositoryDTO. */
export const getRepository = task(
  { name: "github.getRepository", retry: GITHUB_RETRY },
  getRepositoryImpl,
);
