import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { CreateTicketInput, CreateTicketResult } from "./types.js";

/** Raw implementation of intercom.createTicket. */
export async function createTicketImpl(
  input: CreateTicketInput,
  deps: IntercomDeps = defaultDeps,
): Promise<CreateTicketResult> {
  const { id } = await deps.intercom.createTicket(input);
  return { ticketId: id };
}

/** intercom.createTicket — open a ticket, optionally tied to a contact. */
export const createTicket = task(
  { name: "intercom.createTicket", retry: INTERCOM_RETRY },
  createTicketImpl,
);
