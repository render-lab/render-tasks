import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { UpsertContactInput, UpsertContactResult } from "./types.js";

/** Raw implementation of hubspot.upsertContact. */
export async function upsertContactImpl(
  ctx: TaskContext,
  input: UpsertContactInput,
  deps: HubspotDeps = defaultDeps,
): Promise<UpsertContactResult> {
  const { id, created } = await deps.hubspot.upsertContact(
    input.email,
    input.properties ?? {},
  );
  return { contactId: id, created };
}

/** Find-or-create a contact by email. */
export const upsertContact = task(
  { name: "hubspot.upsertContact", retry: HUBSPOT_RETRY },
  upsertContactImpl,
);
