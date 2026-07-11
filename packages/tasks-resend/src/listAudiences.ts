import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { AudienceDTO, ListAudiencesInput } from "./types.js";

/** Raw implementation of resend.listAudiences. */
export async function listAudiencesImpl(
  _input: ListAudiencesInput = {},
  deps: EmailDeps = defaultDeps,
): Promise<AudienceDTO[]> {
  return deps.email.listAudiences();
}

/** resend.listAudiences — list the account's audiences (requires a key). */
export const listAudiences = task(
  { name: "resend.listAudiences", retry: EMAIL_RETRY },
  listAudiencesImpl,
);
