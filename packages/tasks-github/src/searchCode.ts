import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { CodeHitDTO, SearchCodeInput } from "./types.js";

/** Raw implementation of github.searchCode. Searches code across GitHub. */
export async function searchCodeImpl(
  ctx: TaskContext,
  input: SearchCodeInput,
  deps: GitHubDeps = defaultDeps,
): Promise<CodeHitDTO[]> {
  return deps.github.searchCode(input.query, input.limit ?? 30);
}

/** Search code and return flattened hits. */
export const searchCode = task(
  { name: "github.searchCode", retry: GITHUB_RETRY },
  searchCodeImpl,
);
