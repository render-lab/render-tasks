import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_READ_RETRY } from "./retry.js";
import type { SearchTicketsInput, TicketPage } from "./types.js";

/**
 * Raw implementation of zendesk.searchTickets — one bounded page of search
 * results. The port forwards the opaque `afterCursor` verbatim and never
 * auto-paginates, so the caller walks `nextCursor` itself.
 */
export async function searchTicketsImpl(
  ctx: TaskContext,
  input: SearchTicketsInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<TicketPage> {
  return deps.zendesk.searchTickets(input);
}

/** One cursor page of tickets matching a search query. */
export const searchTickets = task(
  { name: "zendesk.searchTickets", retry: ZENDESK_READ_RETRY },
  searchTicketsImpl,
);
