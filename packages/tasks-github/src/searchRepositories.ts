import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { RepositoryDTO, SearchRepositoriesInput } from "./types.js";

/** Raw implementation of github.searchRepositories. Searches repositories across GitHub. */
export async function searchRepositoriesImpl(
  ctx: TaskContext,
  input: SearchRepositoriesInput,
  deps: GitHubDeps = defaultDeps,
): Promise<RepositoryDTO[]> {
  return deps.github.searchRepositories(input.query, input.limit ?? 30);
}

/** Search repositories and return flattened DTOs. */
export const searchRepositories = task(
  { name: "github.searchRepositories", retry: GITHUB_RETRY },
  searchRepositoriesImpl,
);
