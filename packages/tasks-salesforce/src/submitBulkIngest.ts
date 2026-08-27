import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_NO_RETRY } from "./retry.js";
import type { BulkJobRef, SubmitBulkIngestInput } from "./types.js";

/**
 * Raw implementation of salesforce.submitBulkIngest. Creates a Bulk API 2.0
 * ingest job, uploads the CSV, and closes it for processing. An `upsert`
 * operation must name the external ID field it keys on. A submission has no
 * stable idempotency key, so it runs under {@link SALESFORCE_NO_RETRY}: a retry
 * would create a second job rather than resume the first. If the create
 * succeeds but the upload or close step fails, the port throws an error carrying
 * the created job ID so a caller can inspect or abort it.
 */
export async function submitBulkIngestImpl(
  ctx: TaskContext,
  input: SubmitBulkIngestInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<BulkJobRef> {
  if (input.operation === "upsert" && !input.externalIdFieldName) {
    throw new Error(
      "salesforce.submitBulkIngest requires externalIdFieldName when operation is 'upsert'.",
    );
  }
  return deps.salesforce.submitBulkIngest(input);
}

/** Create + upload + close a Bulk ingest job (zero retries). */
export const submitBulkIngest = task(
  { name: "salesforce.submitBulkIngest", retry: SALESFORCE_NO_RETRY },
  submitBulkIngestImpl,
);
