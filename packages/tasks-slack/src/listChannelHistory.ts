import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { SLACK_RETRY } from "./retry.js";
import type { ChannelMessage, ListChannelHistoryInput } from "./types.js";

/** Raw implementation of slack.listChannelHistory. */
export async function listChannelHistoryImpl(
  input: ListChannelHistoryInput,
  deps: SlackDeps = defaultDeps,
): Promise<ChannelMessage[]> {
  const web = requireWeb(deps);
  return web.getChannelHistory(input.channel, input.limit);
}

/** slack.listChannelHistory — read recent channel messages (Web API). */
export const listChannelHistory = task(
  { name: "slack.listChannelHistory", retry: SLACK_RETRY },
  listChannelHistoryImpl,
);
