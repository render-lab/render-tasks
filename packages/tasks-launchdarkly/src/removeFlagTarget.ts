import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_RETRY } from "./retry.js";
import type { RemoveFlagTargetInput, FeatureFlagDTO } from "./types.js";

/**
 * Raw implementation of launchdarkly.removeFlagTarget. Rejects an empty target
 * list before the call, then delegates to the convergent port. Removing targets
 * that are already absent is a no-op, so a retry converges rather than erroring.
 */
export async function removeFlagTargetImpl(
  input: RemoveFlagTargetInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<FeatureFlagDTO> {
  if (input.values.length === 0) {
    throw new Error("launchdarkly.removeFlagTarget requires at least one target value.");
  }
  return deps.launchdarkly.removeFlagTarget(input);
}

/** launchdarkly.removeFlagTarget — remove individually-targeted context keys from a variation. */
export const removeFlagTarget = task(
  { name: "launchdarkly.removeFlagTarget", retry: LAUNCHDARKLY_RETRY },
  removeFlagTargetImpl,
);
