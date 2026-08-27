import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_NO_RETRY } from "./retry.js";
import type { BulkJobRef, SubmitBulkQueryInput } from "./types.js";

/**
 * Raw implementation of salesforce.submitBulkQuery. Submits a Bulk API 2.0 query
 * job, defaulting the operation to `"query"` (use `"queryAll"` to include
 * archived and deleted rows). A submission has no stable idempotency key, so it
 * runs under {@link SALESFORCE_NO_RETRY}: a retry would create a second job.
 */
export async function submitBulkQueryImpl(
  ctx: TaskContext,
  input: SubmitBulkQueryInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<BulkJobRef> {
  return deps.salesforce.submitBulkQuery({
    ...input,
    operation: input.operation ?? "query",
  });
}

/** Submit a Bulk query job (zero retries). */
export const submitBulkQuery = task(
  { name: "salesforce.submitBulkQuery", retry: SALESFORCE_NO_RETRY },
  submitBulkQueryImpl,
);
