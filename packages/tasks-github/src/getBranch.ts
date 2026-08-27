import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { GetBranchInput, GetBranchResult } from "./types.js";

/** Raw implementation of github.getBranch. */
export async function getBranchImpl(
  ctx: TaskContext,
  input: GetBranchInput,
  deps: GitHubDeps = defaultDeps,
): Promise<GetBranchResult> {
  return {
    branch: await deps.github.getBranch(input.owner, input.repo, input.branch),
  };
}

/** Fetch one branch's head commit metadata. */
export const getBranch = task(
  { name: "github.getBranch", retry: GITHUB_RETRY },
  getBranchImpl,
);
