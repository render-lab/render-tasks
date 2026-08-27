import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { UpdateDealInput, UpdateDealResult } from "./types.js";

/** Raw implementation of hubspot.updateDeal. */
export async function updateDealImpl(
  ctx: TaskContext,
  input: UpdateDealInput,
  deps: HubspotDeps = defaultDeps,
): Promise<UpdateDealResult> {
  return deps.hubspot.updateDeal(input.dealId, input.properties);
}

/** Update a deal's properties. */
export const updateDeal = task(
  { name: "hubspot.updateDeal", retry: HUBSPOT_RETRY },
  updateDealImpl,
);
