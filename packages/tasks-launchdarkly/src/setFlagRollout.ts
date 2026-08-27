import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_RETRY } from "./retry.js";
import type { SetFlagRolloutInput, FeatureFlagDTO } from "./types.js";

/**
 * Validate a rollout: LaunchDarkly expresses percentage rollouts in
 * hundred-thousandths, so weights must be nonnegative integers that total
 * exactly 100,000. Rejecting an off-total split before the call avoids a
 * silently-normalized or rejected patch.
 */
export function validateRollout(
  rollout: Array<{ variationId: string; weight: number }>,
): void {
  if (rollout.length === 0) {
    throw new Error("launchdarkly.setFlagRollout requires at least one rollout entry.");
  }
  let total = 0;
  for (const entry of rollout) {
    if (!Number.isInteger(entry.weight) || entry.weight < 0) {
      throw new Error(
        "launchdarkly.setFlagRollout weights must be nonnegative integers.",
      );
    }
    total += entry.weight;
  }
  if (total !== 100_000) {
    throw new Error(
      `launchdarkly.setFlagRollout weights must total exactly 100000, got ${total}.`,
    );
  }
}

/**
 * Raw implementation of launchdarkly.setFlagRollout. Validates the absolute
 * weighted split, then delegates to the convergent port. The rollout is
 * absolute, so sending the same split again yields the same state and a retry
 * never compounds.
 */
export async function setFlagRolloutImpl(
  ctx: TaskContext,
  input: SetFlagRolloutInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<FeatureFlagDTO> {
  validateRollout(input.rollout);
  return deps.launchdarkly.setFlagRollout(input);
}

/** Set an absolute weighted fallthrough rollout. */
export const setFlagRollout = task(
  { name: "launchdarkly.setFlagRollout", retry: LAUNCHDARKLY_RETRY },
  setFlagRolloutImpl,
);
