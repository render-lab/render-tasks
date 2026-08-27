import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { Conversation, SearchConversationsInput } from "./types.js";

/** Raw implementation of intercom.searchConversations. */
export async function searchConversationsImpl(
  ctx: TaskContext,
  input: SearchConversationsInput,
  deps: IntercomDeps = defaultDeps,
): Promise<Conversation[]> {
  return deps.intercom.searchConversations(input);
}

/** Search conversations by a single field query. */
export const searchConversations = task(
  { name: "intercom.searchConversations", retry: INTERCOM_RETRY },
  searchConversationsImpl,
);
