import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { MergeResult, MergeWhenGreenInput } from "./types.js";

/**
 * Raw implementation of github.mergeWhenGreen — a poll-with-retry writer.
 *
 * SDK 0.6.0 has no native await primitive, so this durably "waits" by throwing
 * while checks are pending: the baked-in durable retry re-runs the task until
 * checks resolve. Green → merge. Failing → throw a distinct error so a human is
 * alerted rather than the PR silently merging or the task retrying forever.
 */
export async function mergeWhenGreenImpl(
  input: MergeWhenGreenInput,
  deps: GitHubDeps = defaultDeps,
): Promise<MergeResult> {
  const { owner, repo } = parseRepo(input.repo);
  const state = await deps.github.getPRChecksState(owner, repo, input.number);
  if (state === "pending") {
    throw new Error(`PR #${input.number} checks pending`);
  }
  if (state === "failing") {
    throw new Error(`PR #${input.number} checks failing`);
  }
  return deps.github.mergePR(owner, repo, input.number, input.method ?? "merge");
}

/** github.mergeWhenGreen — merge a PR once its checks pass (durable wait). */
export const mergeWhenGreen = task(
  { name: "github.mergeWhenGreen", retry: GITHUB_RETRY },
  mergeWhenGreenImpl,
);
