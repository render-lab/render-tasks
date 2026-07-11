import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { ListOnCallInput, OnCall } from "./types.js";

/** Raw implementation of pagerduty.listOnCall (REST `GET /oncalls`). */
export async function listOnCallImpl(
  input: ListOnCallInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<OnCall[]> {
  return deps.pagerduty.listOnCall({
    scheduleIds: input.scheduleIds,
    limit: input.limit,
  });
}

/** pagerduty.listOnCall — list who is currently on call, optionally by schedule. */
export const listOnCall = task(
  { name: "pagerduty.listOnCall", retry: PD_RETRY },
  listOnCallImpl,
);
