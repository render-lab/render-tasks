import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_NO_RETRY } from "./retry.js";
import type { CreateFlagInput, FeatureFlagDTO } from "./types.js";

/**
 * Raw implementation of launchdarkly.createFlag. Validates that the flag has at
 * least one variation before spending a call — a flag with no variations is
 * meaningless and LaunchDarkly rejects it. Zero retries: a timed-out create is
 * ambiguous and a retry could create a second flag (LaunchDarkly keys are
 * unique, but a partial success plus retry still hides the ambiguity from the
 * durable run), so the durable task makes exactly one attempt.
 */
export async function createFlagImpl(
  ctx: TaskContext,
  input: CreateFlagInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<FeatureFlagDTO> {
  if (input.variations.length === 0) {
    throw new Error("launchdarkly.createFlag requires at least one variation.");
  }
  return deps.launchdarkly.createFlag(input);
}

/** Create a feature flag in a project. */
export const createFlag = task(
  { name: "launchdarkly.createFlag", retry: LAUNCHDARKLY_NO_RETRY },
  createFlagImpl,
);
