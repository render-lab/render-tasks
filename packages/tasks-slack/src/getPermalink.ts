import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { SLACK_RETRY } from "./retry.js";
import type { GetPermalinkInput, PermalinkResult } from "./types.js";

/** Raw implementation of slack.getPermalink. */
export async function getPermalinkImpl(
  ctx: TaskContext,
  input: GetPermalinkInput,
  deps: SlackDeps = defaultDeps,
): Promise<PermalinkResult> {
  const web = requireWeb(deps);
  return web.getPermalink(input.channel, input.ts);
}

/** Resolve a permalink URL for a message (Web API). */
export const getPermalink = task(
  { name: "slack.getPermalink", retry: SLACK_RETRY },
  getPermalinkImpl,
);
