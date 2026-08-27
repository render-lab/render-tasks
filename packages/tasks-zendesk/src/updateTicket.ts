import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_SAFE_WRITE_RETRY } from "./retry.js";
import type { UpdateTicketInput, UpdateTicketResult } from "./types.js";

/**
 * Raw implementation of zendesk.updateTicket. Safe-write retry
 * (ZENDESK_SAFE_WRITE_RETRY): every update sends `safe_update` + `updated_stamp`
 * (the supplied `updatedAt`), so a replay against a since-changed ticket
 * surfaces as a `ZendeskUpdateConflictError` (HTTP 409) rather than silently
 * clobbering a concurrent edit. The caller re-fetches and decides whether to
 * replay.
 */
export async function updateTicketImpl(
  ctx: TaskContext,
  input: UpdateTicketInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<UpdateTicketResult> {
  const ticket = await deps.zendesk.updateTicket(input);
  return { ticket };
}

/** Optimistic (safe) update of a single ticket. */
export const updateTicket = task(
  { name: "zendesk.updateTicket", retry: ZENDESK_SAFE_WRITE_RETRY },
  updateTicketImpl,
);
