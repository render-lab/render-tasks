import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_SAFE_WRITE_RETRY } from "./retry.js";
import type { StartBulkUpdateInput, ZendeskJobRef } from "./types.js";

/**
 * Raw implementation of zendesk.startBulkUpdate. Kicks off an asynchronous
 * `update_many` job (up to 100 tickets) and returns the job reference to poll
 * with zendesk.awaitJob / zendesk.getJobStatus.
 *
 * Safe-write retry (ZENDESK_SAFE_WRITE_RETRY): unlike a Salesforce bulk
 * submission, every ticket in the batch carries `safe_update` + `updated_stamp`,
 * so a replay converges — a stale row conflicts (409) rather than double-applying.
 */
export async function startBulkUpdateImpl(
  ctx: TaskContext,
  input: StartBulkUpdateInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<ZendeskJobRef> {
  return deps.zendesk.startBulkUpdate(input);
}

/** Start a safe-update `update_many` job over up to 100 tickets. */
export const startBulkUpdate = task(
  { name: "zendesk.startBulkUpdate", retry: ZENDESK_SAFE_WRITE_RETRY },
  startBulkUpdateImpl,
);
