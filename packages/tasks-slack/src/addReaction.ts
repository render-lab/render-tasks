import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { SLACK_RETRY } from "./retry.js";
import type { AddReactionInput, AddReactionResult } from "./types.js";

/** Raw implementation of slack.addReaction. */
export async function addReactionImpl(
  ctx: TaskContext,
  input: AddReactionInput,
  deps: SlackDeps = defaultDeps,
): Promise<AddReactionResult> {
  const web = requireWeb(deps);
  return web.addReaction({
    channel: input.channel,
    ts: input.ts,
    emoji: input.emoji,
  });
}

/** Add an emoji reaction to a message (Web API). */
export const addReaction = task(
  { name: "slack.addReaction", retry: SLACK_RETRY },
  addReactionImpl,
);
