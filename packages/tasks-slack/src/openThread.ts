import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { SLACK_RETRY } from "./retry.js";
import type { OpenThreadInput, ThreadRef } from "./types.js";

/** Raw implementation of slack.openThread. */
export async function openThreadImpl(
  ctx: TaskContext,
  input: OpenThreadInput,
  deps: SlackDeps = defaultDeps,
): Promise<ThreadRef> {
  const web = requireWeb(deps);
  return web.postThreaded({ channel: input.channel, text: input.text });
}

/** Post a root message (Web API) and return its thread ref. */
export const openThread = task(
  { name: "slack.openThread", retry: SLACK_RETRY },
  openThreadImpl,
);
