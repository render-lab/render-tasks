import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type SlackDeps } from "./client.js";
import { renderBlocks } from "./render.js";
import { SLACK_RETRY } from "./retry.js";
import type { PostMessageInput, PostMessageResult } from "./types.js";

/** Raw implementation of slack.postMessage. */
export async function postMessageImpl(
  input: PostMessageInput,
  deps: SlackDeps = defaultDeps,
): Promise<PostMessageResult> {
  const delivered = await deps.slack.post({
    text: input.text,
    blocks: renderBlocks(input),
    attachments: input.attachments,
    username: input.username,
    channel: input.channel,
  });
  return { delivered, channel: input.channel };
}

/** slack.postMessage — post to an incoming webhook (console fallback if unset). */
export const postMessage = task(
  { name: "slack.postMessage", retry: SLACK_RETRY },
  postMessageImpl,
);
