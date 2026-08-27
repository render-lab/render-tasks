import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_READ_RETRY } from "./retry.js";
import type { BulkJob, GetBulkJobInput } from "./types.js";

/**
 * Raw implementation of salesforce.getBulkJob. Thin typed delegation: read the
 * current state and record counters for one ingest or query job. Use
 * {@link awaitBulkJobImpl} to block until the job reaches a terminal state.
 */
export async function getBulkJobImpl(
  ctx: TaskContext,
  input: GetBulkJobInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<BulkJob> {
  return deps.salesforce.getBulkJob(input);
}

/** Read a Bulk job's state and counters. */
export const getBulkJob = task(
  { name: "salesforce.getBulkJob", retry: SALESFORCE_READ_RETRY },
  getBulkJobImpl,
);
