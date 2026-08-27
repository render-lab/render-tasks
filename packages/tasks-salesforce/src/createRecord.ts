import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_NO_RETRY } from "./retry.js";
import type { CreateRecordInput, RecordMutationResult } from "./types.js";

/**
 * Raw implementation of salesforce.createRecord. A create has no stable
 * idempotency key, so it runs under {@link SALESFORCE_NO_RETRY}: a retried
 * attempt would insert a second record rather than resume the first.
 */
export async function createRecordImpl(
  ctx: TaskContext,
  input: CreateRecordInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<RecordMutationResult> {
  const result = await deps.salesforce.createRecord(input);
  return { id: result.id, object: input.object, created: true };
}

/** Insert one record (zero retries). */
export const createRecord = task(
  { name: "salesforce.createRecord", retry: SALESFORCE_NO_RETRY },
  createRecordImpl,
);
