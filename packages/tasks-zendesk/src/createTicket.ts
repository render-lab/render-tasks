import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_NO_RETRY } from "./retry.js";
import type { CreateTicketInput, CreateTicketResult } from "./types.js";

/**
 * Raw implementation of zendesk.createTicket. Zero-retry (ZENDESK_NO_RETRY):
 * ticket creation carries no idempotency key, so a retried attempt would open a
 * second ticket. The durable task fails fast and lets upstream logic decide.
 */
export async function createTicketImpl(
  ctx: TaskContext,
  input: CreateTicketInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<CreateTicketResult> {
  const ticket = await deps.zendesk.createTicket(input);
  return { ticket };
}

/** Open a new ticket. Not retried (no idempotency key). */
export const createTicket = task(
  { name: "zendesk.createTicket", retry: ZENDESK_NO_RETRY },
  createTicketImpl,
);
