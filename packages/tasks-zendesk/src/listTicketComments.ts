import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_READ_RETRY } from "./retry.js";
import type { CommentPage, ListTicketCommentsInput } from "./types.js";

/**
 * Raw implementation of zendesk.listTicketComments — one bounded cursor page of
 * a ticket's comments. The opaque `afterCursor` is forwarded verbatim; the
 * caller walks `nextCursor`.
 */
export async function listTicketCommentsImpl(
  ctx: TaskContext,
  input: ListTicketCommentsInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<CommentPage> {
  return deps.zendesk.listTicketComments(input);
}

/** One cursor page of a ticket's comments. */
export const listTicketComments = task(
  { name: "zendesk.listTicketComments", retry: ZENDESK_READ_RETRY },
  listTicketCommentsImpl,
);
