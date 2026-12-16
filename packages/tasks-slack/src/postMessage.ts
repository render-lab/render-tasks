import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SlackDeps } from "./client.js";
import { renderBlocks } from "./render.js";
import { SLACK_NO_RETRY } from "./retry.js";
import type { PostMessageInput, PostMessageResult } from "./types.js";

/** Raw implementation of slack.postMessage. */
export async function postMessageImpl(
  ctx: TaskContext,
  input: PostMessageInput,
  deps: SlackDeps = defaultDeps,
): Promise<PostMessageResult> {
  const blocks = renderBlocks(input);

  // A webhook is locked to one channel and returns no ts. When a channel is given
  // and a Web API bot token is configured, post via chat.postMessage so the
  // channel is honored and the message ts comes back (for slack.awaitReaction).
  if (input.channel && deps.web) {
    const ref = await deps.web.postMessage({
      channel: input.channel,
      text: input.text,
      blocks,
      unfurlLinks: input.unfurlLinks,
      unfurlMedia: input.unfurlMedia,
    });
    return { delivered: true, channel: ref.channel, ts: ref.ts };
  }

  const delivered = await deps.slack.post({
    text: input.text,
    blocks,
    attachments: input.attachments,
    username: input.username,
    channel: input.channel,
    unfurlLinks: input.unfurlLinks,
    unfurlMedia: input.unfurlMedia,
  });
  return { delivered, channel: input.channel };
}

/** Post via the Web API (bot token) when a channel is set, else an incoming
 *  webhook (console fallback if neither is configured). */
export const postMessage = task(
  { name: "slack.postMessage", retry: SLACK_NO_RETRY },
  postMessageImpl,
);
