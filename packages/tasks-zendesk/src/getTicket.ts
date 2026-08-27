import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_READ_RETRY } from "./retry.js";
import type { GetTicketInput, ZendeskTicket } from "./types.js";

/** Raw implementation of zendesk.getTicket — a thin typed delegation to the port. */
export async function getTicketImpl(
  ctx: TaskContext,
  input: GetTicketInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<ZendeskTicket> {
  return deps.zendesk.getTicket(input.ticketId);
}

/** Fetch one ticket by ID. */
export const getTicket = task(
  { name: "zendesk.getTicket", retry: ZENDESK_READ_RETRY },
  getTicketImpl,
);
