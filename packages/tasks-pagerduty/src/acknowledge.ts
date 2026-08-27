import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { AckInput, EventResult } from "./types.js";

/** Raw implementation of pagerduty.acknowledge (Events API v2, `event_action: "acknowledge"`). */
export async function acknowledgeImpl(
  ctx: TaskContext,
  input: AckInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<EventResult> {
  return deps.pagerduty.enqueue("acknowledge", { dedupKey: input.dedupKey });
}

/** Acknowledge an open incident by its dedup key. */
export const acknowledge = task(
  { name: "pagerduty.acknowledge", retry: PD_RETRY },
  acknowledgeImpl,
);
