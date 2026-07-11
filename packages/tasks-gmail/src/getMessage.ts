import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { GetMessageInput, GmailFullMessage } from "./types.js";

/** Raw implementation of gmail.getMessage. */
export async function getMessageImpl(
  input: GetMessageInput,
  deps: GmailDeps = defaultDeps,
): Promise<GmailFullMessage> {
  return deps.gmail.getFullMessage(input.id);
}

/** gmail.getMessage — read one full message including its decoded body. */
export const getMessage = task(
  { name: "gmail.getMessage", retry: GMAIL_RETRY },
  getMessageImpl,
);
