import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_SAFE_WRITE_RETRY } from "./retry.js";
import type { RecordMutationResult, UpsertRecordInput } from "./types.js";

/**
 * Raw implementation of salesforce.upsertRecord. Keying on an external ID makes
 * the write idempotent — a replay converges on the same record — so it runs
 * under {@link SALESFORCE_SAFE_WRITE_RETRY}. The port reports whether the record
 * was created (HTTP 201) or updated (HTTP 204); that flag is preserved.
 */
export async function upsertRecordImpl(
  ctx: TaskContext,
  input: UpsertRecordInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<RecordMutationResult> {
  const result = await deps.salesforce.upsertRecord(input);
  return { id: result.id, object: input.object, created: result.created };
}

/** Idempotent external-ID upsert. */
export const upsertRecord = task(
  { name: "salesforce.upsertRecord", retry: SALESFORCE_SAFE_WRITE_RETRY },
  upsertRecordImpl,
);
