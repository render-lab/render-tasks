import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_READ_RETRY } from "./retry.js";
import type {
  IncrementalExportTicketsInput,
  IncrementalTicketPage,
} from "./types.js";

/**
 * Raw implementation of zendesk.incrementalExportTickets. Reads one page of the
 * cursor-based incremental export: the first call passes `startTime`, every
 * later call passes only the opaque `cursor` from the previous page.
 * `endOfStream` — not the ticket count — signals the caller to stop.
 */
export async function incrementalExportTicketsImpl(
  ctx: TaskContext,
  input: IncrementalExportTicketsInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<IncrementalTicketPage> {
  return deps.zendesk.incrementalExportTickets(input);
}

/** One page of the cursor incremental ticket export. */
export const incrementalExportTickets = task(
  { name: "zendesk.incrementalExportTickets", retry: ZENDESK_READ_RETRY },
  incrementalExportTicketsImpl,
);
