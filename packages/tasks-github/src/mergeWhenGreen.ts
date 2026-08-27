import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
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
  ctx: TaskContext,
  input: MergeWhenGreenInput,
  deps: GitHubDeps = defaultDeps,
): Promise<MergeResult> {
  const { owner, repo } = parseRepo(input.repo);
  return pollGate({
    state: async () => {
      const checks = await deps.github.getPRChecksState(owner, repo, input.number);
      return checks === "green" ? "done" : checks === "failing" ? "fail" : "wait";
    },
    onDone: () => deps.github.mergePR(owner, repo, input.number, input.method ?? "merge"),
    waitMessage: `PR #${input.number} checks pending`,
    failMessage: `PR #${input.number} checks failing`,
  });
}

/** Merge a PR once its checks pass (wait). */
export const mergeWhenGreen = task(
  { name: "github.mergeWhenGreen", retry: GITHUB_RETRY },
  mergeWhenGreenImpl,
);
