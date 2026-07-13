import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_RETRY } from "./retry.js";
import type { FeatureFlagDTO, UpdateFeatureFlagInput } from "./types.js";

/** Rollout percentage must sit within 0..100 when supplied. */
export const MIN_ROLLOUT = 0;
export const MAX_ROLLOUT = 100;

/** Reject an out-of-range rollout percentage; a nullish value is a no-op. */
export function assertRollout(rollout: number | null | undefined): void {
  if (rollout === null || rollout === undefined) return;
  if (!Number.isFinite(rollout) || rollout < MIN_ROLLOUT || rollout > MAX_ROLLOUT) {
    throw new Error(
      `rolloutPercentage must be between ${MIN_ROLLOUT} and ${MAX_ROLLOUT}, received ${rollout}.`,
    );
  }
}

/**
 * Raw implementation of posthog.updateFeatureFlag — patch a feature flag with
 * absolute values. Rejects an empty patch (nothing to change) and validates the
 * rollout percentage. The patch is an absolute convergent write, so it runs
 * under transient retry: replaying it lands the same final state.
 */
export async function updateFeatureFlagImpl(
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

/** posthog.updateFeatureFlag — patch a feature flag with absolute values. */
export const updateFeatureFlag = task(
  { name: "posthog.updateFeatureFlag", retry: POSTHOG_RETRY },
  updateFeatureFlagImpl,
);
