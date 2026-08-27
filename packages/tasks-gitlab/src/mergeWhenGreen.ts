import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { MergeResult, MergeWhenGreenInput } from "./types.js";

/**
 * Raw implementation of gitlab.mergeWhenGreen — a poll-with-retry writer.
 *
 * SDK 0.6.0 has no native await primitive, so this durably "waits" by throwing
 * while the pipeline is pending: the baked-in durable retry re-runs the task
 * until checks resolve. Green → merge. Failing → throw a distinct error so a
 * human is alerted rather than the MR silently merging or retrying forever.
 */
export async function mergeWhenGreenImpl(
  ctx: TaskContext,
  input: MergeWhenGreenInput,
  deps: GitLabDeps = defaultDeps,
): Promise<MergeResult> {
  return pollGate({
    state: async () => {
      const checks = await deps.gitlab.getMrChecksState(input.project, input.iid);
      return checks === "green" ? "done" : checks === "failing" ? "fail" : "wait";
    },
    onDone: () => deps.gitlab.mergeMr(input.project, input.iid),
    waitMessage: `MR !${input.iid} checks pending`,
    failMessage: `MR !${input.iid} checks failing`,
  });
}

/** Merge an MR once its pipeline passes (wait). */
export const mergeWhenGreen = task(
  { name: "gitlab.mergeWhenGreen", retry: GITLAB_RETRY },
  mergeWhenGreenImpl,
);
