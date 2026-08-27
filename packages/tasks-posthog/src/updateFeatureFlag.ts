import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_RETRY } from "./retry.js";
import type { FeatureFlagDTO, UpdateFeatureFlagInput } from "./types.js";
import { assertRollout } from "./rollout.js";

// Rollout validation lives in the task-free ./rollout module so createFeatureFlag
// can reuse it without registering this task. Re-exported for backward compat.
export { assertRollout, MIN_ROLLOUT, MAX_ROLLOUT } from "./rollout.js";

/**
 * Raw implementation of posthog.updateFeatureFlag — patch a feature flag with
 * absolute values. Rejects an empty patch (nothing to change) and validates the
 * rollout percentage. The patch is an absolute convergent write, so it runs
 * under transient retry: replaying it lands the same final state.
 */
export async function updateFeatureFlagImpl(
  ctx: TaskContext,
  input: UpdateFeatureFlagInput,
  deps: PostHogDeps = defaultDeps,
): Promise<FeatureFlagDTO> {
  const empty =
    input.name === undefined &&
    input.active === undefined &&
    input.filters === undefined &&
    input.rolloutPercentage === undefined;
  if (empty) {
    throw new Error(
      "updateFeatureFlag requires at least one of name, active, filters, or rolloutPercentage.",
    );
  }
  assertRollout(input.rolloutPercentage);
  return deps.posthog.updateFeatureFlag(input);
}

/** Patch a feature flag with absolute values. */
export const updateFeatureFlag = task(
  { name: "posthog.updateFeatureFlag", retry: POSTHOG_RETRY },
  updateFeatureFlagImpl,
);
