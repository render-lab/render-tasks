import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_READ_RETRY } from "./retry.js";
import type { GetJobStatusInput, ZendeskJob } from "./types.js";

/**
 * Raw implementation of zendesk.getJobStatus — a single, non-blocking read of a
 * job's current state. Use zendesk.awaitJob to block until terminal.
 */
export async function getJobStatusImpl(
  ctx: TaskContext,
  input: GetJobStatusInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<ZendeskJob> {
  return deps.zendesk.getJobStatus(input.jobId);
}

/** Read a bulk/async job's current status once. */
export const getJobStatus = task(
  { name: "zendesk.getJobStatus", retry: ZENDESK_READ_RETRY },
  getJobStatusImpl,
);
