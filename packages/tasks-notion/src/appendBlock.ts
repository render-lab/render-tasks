import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type NotionDeps } from "./client.js";
import { chunkBlocks, markdownToBlocks } from "./markdown.js";
import { NOTION_NO_RETRY } from "./retry.js";
import type { AppendBlockInput, AppendBlockResult } from "./types.js";

/**
 * Raw implementation of notion.appendBlock. Notion caps each append request at
 * 100 children, so the converted blocks are appended in sequential chunks.
 */
export async function appendBlockImpl(
  ctx: TaskContext,
  input: AppendBlockInput,
  deps: NotionDeps = defaultDeps,
): Promise<AppendBlockResult> {
  const blocks = markdownToBlocks(input.markdown);
  let appended = 0;
  for (const chunk of chunkBlocks(blocks)) {
    appended += await deps.notion.appendChildren(input.pageId, chunk);
  }
  return { pageId: input.pageId, appended };
}

/** Append markdown content to a page as Notion blocks. */
export const appendBlock = task(
  { name: "notion.appendBlock", retry: NOTION_NO_RETRY },
  appendBlockImpl,
);
