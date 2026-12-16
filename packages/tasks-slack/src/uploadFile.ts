import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { SLACK_NO_RETRY } from "./retry.js";
import type { UploadFileInput, UploadFileResult } from "./types.js";

/** Raw implementation of slack.uploadFile. */
export async function uploadFileImpl(
  ctx: TaskContext,
  input: UploadFileInput,
  deps: SlackDeps = defaultDeps,
): Promise<UploadFileResult> {
  const web = requireWeb(deps);
  return web.uploadFile({
    channel: input.channel,
    filename: input.filename,
    content: input.content,
    title: input.title,
    threadTs: input.threadTs,
  });
}

/** Upload a text snippet to a channel/thread (Web API). */
export const uploadFile = task(
  { name: "slack.uploadFile", retry: SLACK_NO_RETRY },
  uploadFileImpl,
);
