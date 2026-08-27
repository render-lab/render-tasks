import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type NotionDeps } from "./client.js";
import { blocksToMarkdown } from "./markdown.js";
import { NOTION_RETRY } from "./retry.js";
import type { PageToMarkdownInput, PageToMarkdownResult } from "./types.js";

/** Raw implementation of notion.pageToMarkdown. */
export async function pageToMarkdownImpl(
  ctx: TaskContext,
  input: PageToMarkdownInput,
  deps: NotionDeps = defaultDeps,
): Promise<PageToMarkdownResult> {
  const blocks = await deps.notion.listChildren(input.pageId);
  return { markdown: blocksToMarkdown(blocks), blocks: blocks.length };
}

/** Read a page's top-level blocks as markdown. */
export const pageToMarkdown = task(
  { name: "notion.pageToMarkdown", retry: NOTION_RETRY },
  pageToMarkdownImpl,
);
