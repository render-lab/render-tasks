import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { MoveDealStageInput, MoveDealStageResult } from "./types.js";

/**
 * Raw implementation of hubspot.moveDealStage — a thin wrapper over updateDeal
 * that sets only the `dealstage` property.
 */
export async function moveDealStageImpl(
  ctx: TaskContext,
  input: MoveDealStageInput,
  deps: HubspotDeps = defaultDeps,
): Promise<MoveDealStageResult> {
  return deps.hubspot.updateDeal(input.dealId, { dealstage: input.stage });
}

/** Set a deal's stage. */
export const moveDealStage = task(
  { name: "hubspot.moveDealStage", retry: HUBSPOT_RETRY },
  moveDealStageImpl,
);
