import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_RETRY } from "./retry.js";
import type { AddFlagTargetInput, FeatureFlagDTO } from "./types.js";

/**
 * Raw implementation of launchdarkly.addFlagTarget. Rejects an empty target
 * list before the call, then delegates to the convergent port. Adding targets
 * that already exist is a no-op, so a retry converges rather than duplicating a
 * target.
 */
export async function addFlagTargetImpl(
  ctx: TaskContext,
  input: AddFlagTargetInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<FeatureFlagDTO> {
  if (input.values.length === 0) {
    throw new Error("launchdarkly.addFlagTarget requires at least one target value.");
  }
  return deps.launchdarkly.addFlagTarget(input);
}

/** Add individually-targeted context keys to a variation. */
export const addFlagTarget = task(
  { name: "launchdarkly.addFlagTarget", retry: LAUNCHDARKLY_RETRY },
  addFlagTargetImpl,
);
