import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { CreateDealInput, CreateDealResult } from "./types.js";

/** Raw implementation of hubspot.createDeal. */
export async function createDealImpl(
  ctx: TaskContext,
  input: CreateDealInput,
  deps: HubspotDeps = defaultDeps,
): Promise<CreateDealResult> {
  const { id } = await deps.hubspot.createDeal(input);
  return { dealId: id };
}

/** Create a deal, optionally associated to a contact. */
export const createDeal = task(
  { name: "hubspot.createDeal", retry: HUBSPOT_RETRY },
  createDealImpl,
);
