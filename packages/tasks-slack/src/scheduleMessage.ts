import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { SLACK_RETRY } from "./retry.js";
import type { ScheduleMessageInput, ScheduleMessageResult } from "./types.js";

/** Raw implementation of slack.scheduleMessage. */
export async function scheduleMessageImpl(
  input: ScheduleMessageInput,
  deps: SlackDeps = defaultDeps,
): Promise<ScheduleMessageResult> {
  const web = requireWeb(deps);
  return web.scheduleMessage({
    channel: input.channel,
    text: input.text,
    postAt: input.postAt,
  });
}

/** slack.scheduleMessage — schedule a message for a future time (Web API). */
export const scheduleMessage = task(
  { name: "slack.scheduleMessage", retry: SLACK_RETRY },
  scheduleMessageImpl,
);
