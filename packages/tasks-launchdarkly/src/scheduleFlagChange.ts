import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_NO_RETRY } from "./retry.js";
import type { ScheduleFlagChangeInput, ScheduledChangeDTO } from "./types.js";

/** RFC 3339 date-time, e.g. `2026-07-14T00:00:00Z` or `2026-07-14T00:00:00.500+02:00`. */
const RFC_3339 =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Raw implementation of launchdarkly.scheduleFlagChange. Rejects a non-RFC-3339
 * execution date and an empty instruction list before the call. Zero retries:
 * scheduled-change creation has no find-or-create identity, so a retry could
 * schedule the change twice. (Scheduled changes require a LaunchDarkly
 * Enterprise plan.)
 */
export async function scheduleFlagChangeImpl(
  ctx: TaskContext,
  input: ScheduleFlagChangeInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<ScheduledChangeDTO> {
  if (!RFC_3339.test(input.executionDate) || Number.isNaN(Date.parse(input.executionDate))) {
    throw new Error(
      `launchdarkly.scheduleFlagChange requires an RFC 3339 executionDate, got ${input.executionDate}.`,
    );
  }
  if (input.instructions.length === 0) {
    throw new Error(
      "launchdarkly.scheduleFlagChange requires at least one instruction.",
    );
  }
  return deps.launchdarkly.scheduleFlagChange(input);
}

/** Schedule a flag change for a future time. */
export const scheduleFlagChange = task(
  { name: "launchdarkly.scheduleFlagChange", retry: LAUNCHDARKLY_NO_RETRY },
  scheduleFlagChangeImpl,
);
