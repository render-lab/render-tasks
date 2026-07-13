import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_NO_RETRY } from "./retry.js";
import type { CreateFeatureFlagInput, FeatureFlagDTO } from "./types.js";
import { assertRollout } from "./updateFeatureFlag.js";

/**
 * Raw implementation of posthog.createFeatureFlag — create a feature flag.
 * Validates the rollout percentage, then delegates once. Zero retries: a create
 * can duplicate the flag after an ambiguous timeout, and the key uniqueness
 * constraint would then surface as a hard error on the retry.
 */
export async function createFeatureFlagImpl(
  input: CreateFeatureFlagInput,
  deps: PostHogDeps = defaultDeps,
): Promise<FeatureFlagDTO> {
  assertRollout(input.rolloutPercentage);
  return deps.posthog.createFeatureFlag(input);
}

/** posthog.createFeatureFlag — create a feature flag. */
export const createFeatureFlag = task(
  { name: "posthog.createFeatureFlag", retry: POSTHOG_NO_RETRY },
  createFeatureFlagImpl,
);
