import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type EmailDeps } from "./client.js";
import { EMAIL_RETRY } from "./retry.js";
import type { AudienceDTO, ListAudiencesInput } from "./types.js";

/** Raw implementation of resend.listAudiences. */
export async function listAudiencesImpl(
  ctx: TaskContext,
  _input: ListAudiencesInput = {},
  deps: EmailDeps = defaultDeps,
): Promise<AudienceDTO[]> {
  return deps.email.listAudiences();
}

/** List the account's audiences (requires a key). */
export const listAudiences = task(
  { name: "resend.listAudiences", retry: EMAIL_RETRY },
  listAudiencesImpl,
);
