import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { SLACK_RETRY } from "./retry.js";
import type { ThreadRef, UpdateMessageInput } from "./types.js";

/** Raw implementation of slack.updateMessage. */
export async function updateMessageImpl(
  input: UpdateMessageInput,
  deps: SlackDeps = defaultDeps,
): Promise<ThreadRef> {
  const web = requireWeb(deps);
  return web.update({
    channel: input.channel,
    ts: input.ts,
    text: input.text,
    blocks: input.blocks,
  });
}

/** slack.updateMessage — edit an existing message in place (Web API). */
export const updateMessage = task(
  { name: "slack.updateMessage", retry: SLACK_RETRY },
  updateMessageImpl,
);
