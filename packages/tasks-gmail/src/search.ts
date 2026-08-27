import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { GmailMessage, SearchInput } from "./types.js";

/** Raw implementation of gmail.search. */
export async function searchImpl(
  ctx: TaskContext,
  input: SearchInput,
  deps: GmailDeps = defaultDeps,
): Promise<GmailMessage[]> {
  return deps.gmail.search(input.query, input.limit ?? 20);
}

/** Search messages with Gmail query syntax (default limit 20). */
export const search = task(
  { name: "gmail.search", retry: GMAIL_RETRY },
  searchImpl,
);
