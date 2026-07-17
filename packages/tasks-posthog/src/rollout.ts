/**
 * Shared rollout-percentage validation for feature-flag tasks. This is a plain
 * helper module — it registers no task — so createFeatureFlag and
 * updateFeatureFlag can both import it without one task's subpath dragging the
 * other's `task()` registration in as a side effect.
 */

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
