import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { ListTreeInput, ListTreeResult } from "./types.js";

/** Raw implementation of github.listTree. Lists every blob path in a repo tree. */
export async function listTreeImpl(
  ctx: TaskContext,
  input: ListTreeInput,
  deps: GitHubDeps = defaultDeps,
): Promise<ListTreeResult> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.listTree(owner, repo, input.ref, input.recursive ?? true);
}

/** List every blob path in a repo at a ref. One API call; flags truncation. */
export const listTree = task(
  { name: "github.listTree", retry: GITHUB_RETRY },
  listTreeImpl,
);
