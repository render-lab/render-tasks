import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_AWAIT_RETRY } from "./retry.js";
import type { AwaitBulkJobInput, BulkJob } from "./types.js";

/**
 * Raw implementation of salesforce.awaitBulkJob. Poll-by-throwing awaiter: read
 * the job once and either return it (terminal success), throw a progress error
 * (still pending — the durable {@link SALESFORCE_AWAIT_RETRY} re-runs the task on
 * a fixed cadence), or throw a terminal error naming the job ID (Aborted /
 * Failed) so the workflow stops retrying. The pending-state throw is intentional
 * and must not be caught.
 */
export async function awaitBulkJobImpl(
  ctx: TaskContext,
  input: AwaitBulkJobInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<BulkJob> {
  const job = await deps.salesforce.getBulkJob(input);
  switch (job.state) {
    case "JobComplete":
      return job;
    case "Open":
    case "UploadComplete":
    case "InProgress":
      throw new Error(
        `Salesforce bulk job ${input.jobId} is ${job.state}; still processing.`,
      );
    case "Aborted":
    case "Failed":
      throw new Error(
        `Salesforce bulk job ${input.jobId} ended terminally with state ${job.state}` +
          (job.errorMessage ? `: ${job.errorMessage}` : "."),
      );
    default: {
      const exhaustive: never = job.state;
      throw new Error(`Unknown Salesforce bulk job state: ${exhaustive}`);
    }
  }
}

/** Block until a Bulk job completes, or throw on failure. */
export const awaitBulkJob = task(
  { name: "salesforce.awaitBulkJob", retry: SALESFORCE_AWAIT_RETRY },
  awaitBulkJobImpl,
);
