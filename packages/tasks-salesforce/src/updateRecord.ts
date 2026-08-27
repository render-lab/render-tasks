import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_SAFE_WRITE_RETRY } from "./retry.js";
import type { UpdateRecordInput, UpdateRecordResult } from "./types.js";

/**
 * Raw implementation of salesforce.updateRecord. A PATCH by record ID is a
 * convergent write — replaying it lands the same field values — so it runs under
 * {@link SALESFORCE_SAFE_WRITE_RETRY}.
 */
export async function updateRecordImpl(
  ctx: TaskContext,
  input: UpdateRecordInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<UpdateRecordResult> {
  await deps.salesforce.updateRecord(input);
  return { id: input.recordId, object: input.object, updated: true };
}

/** Convergent PATCH by record ID. */
export const updateRecord = task(
  { name: "salesforce.updateRecord", retry: SALESFORCE_SAFE_WRITE_RETRY },
  updateRecordImpl,
);
