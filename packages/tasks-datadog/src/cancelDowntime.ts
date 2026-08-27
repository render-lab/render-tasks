import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_RETRY } from "./retry.js";
import type { CancelDowntimeInput, CancelDowntimeResult } from "./types.js";

/**
 * Raw implementation of datadog.cancelDowntime. The port resolves `"canceled"`
 * for a successful delete and `"absent"` when Datadog reports the downtime is
 * already gone (404). Both converge to a settled cancellation, so a repeated
 * delete is safe under the general retry.
 */
export async function cancelDowntimeImpl(
  ctx: TaskContext,
  input: CancelDowntimeInput,
  deps: DatadogDeps = defaultDeps,
): Promise<CancelDowntimeResult> {
  await deps.datadog.cancelDowntime(input.downtimeId);
  return { downtimeId: input.downtimeId, canceled: true };
}

/** Cancel a downtime; a repeated delete converges. */
export const cancelDowntime = task(
  { name: "datadog.cancelDowntime", retry: DATADOG_RETRY },
  cancelDowntimeImpl,
);
