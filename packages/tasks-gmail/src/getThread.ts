import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { GetThreadInput, GmailThread } from "./types.js";

/** Raw implementation of gmail.getThread. */
export async function getThreadImpl(
  input: GetThreadInput,
  deps: GmailDeps = defaultDeps,
): Promise<GmailThread> {
  return deps.gmail.getThread(input.id);
}

/** gmail.getThread — read a whole thread as its member message DTOs. */
export const getThread = task(
  { name: "gmail.getThread", retry: GMAIL_RETRY },
  getThreadImpl,
);
