import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { EventResult, TriggerInput } from "./types.js";

/** Raw implementation of pagerduty.trigger (Events API v2, `event_action: "trigger"`). */
export async function triggerImpl(
  ctx: TaskContext,
  input: TriggerInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<EventResult> {
  return deps.pagerduty.enqueue("trigger", {
    summary: input.summary,
    source: input.source,
    severity: input.severity ?? "error",
    dedupKey: input.dedupKey,
    details: input.details,
  });
}

/** Open (or dedupe onto) an incident via the Events API. */
export const trigger = task(
  { name: "pagerduty.trigger", retry: PD_RETRY },
  triggerImpl,
);
