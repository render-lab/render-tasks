import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { MergeResult, MergeWhenGreenInput } from "./types.js";

/** Check a single head commit per attempt. GitHub rejects the merge if the head moves. */
export async function mergeWhenGreenImpl(
  ctx: TaskContext,
  input: MergeWhenGreenInput,
  deps: GitHubDeps = defaultDeps,
): Promise<MergeResult> {
  const { owner, repo } = parseRepo(input.repo);
  const { state, sha } = await deps.github.getPRChecksState(owner, repo, input.number);
  if (state !== "green") throw new Error(`PR #${input.number} checks ${state}`);
  if (!sha) throw new Error("Missing pull request head SHA");
  return deps.github.mergePR(owner, repo, input.number, input.method ?? "merge", sha);
}

/** Merge a PR once its checks pass (wait). */
export const mergeWhenGreen = task(
  { name: "github.mergeWhenGreen", retry: GITHUB_RETRY },
  mergeWhenGreenImpl,
);
