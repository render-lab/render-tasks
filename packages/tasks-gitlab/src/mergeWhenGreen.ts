import { task } from "@renderinc/sdk/workflows";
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
  input: MergeWhenGreenInput,
  deps: GitLabDeps = defaultDeps,
): Promise<MergeResult> {
  const state = await deps.gitlab.getMrChecksState(input.project, input.iid);
  if (state === "pending") {
    throw new Error(`MR !${input.iid} checks pending`);
  }
  if (state === "failing") {
    throw new Error(`MR !${input.iid} checks failing`);
  }
  return deps.gitlab.mergeMr(input.project, input.iid);
}

/** gitlab.mergeWhenGreen — merge an MR once its pipeline passes (durable wait). */
export const mergeWhenGreen = task(
  { name: "gitlab.mergeWhenGreen", retry: GITLAB_RETRY },
  mergeWhenGreenImpl,
);
