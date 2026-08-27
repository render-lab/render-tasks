import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { EventResult, ResolveInput } from "./types.js";

/** Raw implementation of pagerduty.resolve (Events API v2, `event_action: "resolve"`). */
export async function resolveImpl(
  ctx: TaskContext,
  input: ResolveInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<EventResult> {
  return deps.pagerduty.enqueue("resolve", { dedupKey: input.dedupKey });
}

/** Resolve an open incident by its dedup key. */
export const resolve = task(
  { name: "pagerduty.resolve", retry: PD_RETRY },
  resolveImpl,
);
