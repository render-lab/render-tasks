import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_SAFE_WRITE_RETRY } from "./retry.js";
import type { CancelBulkJobInput, CancelBulkJobResult } from "./types.js";

/**
 * Raw implementation of salesforce.cancelBulkJob. Aborts an ingest or query job.
 * The abort is idempotent — the port normalizes an already-terminal job (404) to
 * an `Aborted` ref — so it runs under {@link SALESFORCE_SAFE_WRITE_RETRY}.
 */
export async function cancelBulkJobImpl(
  ctx: TaskContext,
  input: CancelBulkJobInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<CancelBulkJobResult> {
  return deps.salesforce.cancelBulkJob(input);
}

/** Abort a Bulk ingest or query job. */
export const cancelBulkJob = task(
  { name: "salesforce.cancelBulkJob", retry: SALESFORCE_SAFE_WRITE_RETRY },
  cancelBulkJobImpl,
);
