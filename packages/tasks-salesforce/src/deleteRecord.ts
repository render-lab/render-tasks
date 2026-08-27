import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_SAFE_WRITE_RETRY } from "./retry.js";
import type { DeleteRecordInput, DeleteRecordResult } from "./types.js";

/**
 * Raw implementation of salesforce.deleteRecord. A delete by record ID is
 * convergent — the port normalizes a 404 (already gone) to success — so it runs
 * under {@link SALESFORCE_SAFE_WRITE_RETRY}. A successful port call means the
 * record is deleted.
 */
export async function deleteRecordImpl(
  ctx: TaskContext,
  input: DeleteRecordInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<DeleteRecordResult> {
  await deps.salesforce.deleteRecord(input);
  return { id: input.recordId, object: input.object, deleted: true };
}

/** Convergent delete by record ID. */
export const deleteRecord = task(
  { name: "salesforce.deleteRecord", retry: SALESFORCE_SAFE_WRITE_RETRY },
  deleteRecordImpl,
);
