import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_NO_RETRY } from "./retry.js";
import type { ReplyToTicketInput, ReplyToTicketResult } from "./types.js";

/**
 * Raw implementation of zendesk.replyToTicket. Zero-retry (ZENDESK_NO_RETRY):
 * a comment carries no idempotency key, so a retried attempt would post a
 * duplicate reply. The durable task fails fast instead.
 */
export async function replyToTicketImpl(
  ctx: TaskContext,
  input: ReplyToTicketInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<ReplyToTicketResult> {
  const ticket = await deps.zendesk.replyToTicket(input);
  return { ticket };
}

/** Add a public or internal comment. Not retried. */
export const replyToTicket = task(
  { name: "zendesk.replyToTicket", retry: ZENDESK_NO_RETRY },
  replyToTicketImpl,
);
