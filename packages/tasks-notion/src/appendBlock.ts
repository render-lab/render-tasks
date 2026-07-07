import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type NotionDeps } from "./client.js";
import { markdownToBlocks } from "./markdown.js";
import { NOTION_RETRY } from "./retry.js";
import type { AppendBlockInput, AppendBlockResult } from "./types.js";

/** Raw implementation of notion.appendBlock. */
export async function appendBlockImpl(
  input: AppendBlockInput,
  deps: NotionDeps = defaultDeps,
): Promise<AppendBlockResult> {
  const blocks = markdownToBlocks(input.markdown);
  const appended = await deps.notion.appendChildren(input.pageId, blocks);
  return { pageId: input.pageId, appended };
}

/** notion.appendBlock — append minimal-markdown content to a page. */
export const appendBlock = task(
  { name: "notion.appendBlock", retry: NOTION_RETRY },
  appendBlockImpl,
);
