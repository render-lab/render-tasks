import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_NO_RETRY } from "./retry.js";
import type { DowntimeDTO, ScheduleDowntimeInput } from "./types.js";

/**
 * Raw implementation of datadog.scheduleDowntime. Scheduling has no stable
 * request idempotency key, so a retry would create a second overlapping
 * downtime — hence zero retries.
 */
export async function scheduleDowntimeImpl(
  ctx: TaskContext,
  input: ScheduleDowntimeInput,
  deps: DatadogDeps = defaultDeps,
): Promise<DowntimeDTO> {
  return deps.datadog.scheduleDowntime(input);
}

/** Mute alerts for a scope (non-idempotent, no retry). */
export const scheduleDowntime = task(
  { name: "datadog.scheduleDowntime", retry: DATADOG_NO_RETRY },
  scheduleDowntimeImpl,
);
