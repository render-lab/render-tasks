import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_AWAIT_RETRY } from "./retry.js";
import type {
  AwaitMonitorRecoveryInput,
  AwaitMonitorRecoveryResult,
  MonitorState,
} from "./types.js";

/**
 * Raw implementation of datadog.awaitMonitorRecovery. Poll-by-throwing: read
 * the monitor's overall state and, via {@link pollGate}, treat `"OK"` as done,
 * `"Unknown"` as a terminal failure a human should see, and every other state
 * as still-recovering so the fixed-interval durable retry re-polls. Monitor
 * state handling is exhaustive.
 */
export async function awaitMonitorRecoveryImpl(
  ctx: TaskContext,
  input: AwaitMonitorRecoveryInput,
  deps: DatadogDeps = defaultDeps,
): Promise<AwaitMonitorRecoveryResult> {
  return pollGate({
    state: async () => {
      const monitor = await deps.datadog.getMonitor(input.monitorId);
      const overallState: MonitorState = monitor.overallState;
      switch (overallState) {
        case "OK":
          return "done";
        case "Unknown":
          return "fail";
        case "Alert":
        case "Warn":
        case "No Data":
          return "wait";
        default: {
          const exhaustive: never = overallState;
          throw new Error(`Unknown Datadog monitor state: ${exhaustive}`);
        }
      }
    },
    onDone: async () => ({
      monitorId: input.monitorId,
      state: "OK" as const,
      recovered: true as const,
    }),
    waitMessage: `Datadog monitor ${input.monitorId} still not recovered.`,
    failMessage: `Datadog monitor ${input.monitorId}: monitor state is unknown.`,
  });
}

/** Block until a monitor returns to OK. */
export const awaitMonitorRecovery = task(
  { name: "datadog.awaitMonitorRecovery", retry: DATADOG_AWAIT_RETRY },
  awaitMonitorRecoveryImpl,
);
