import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type NotionDeps, type NotionPort, type RawBlock } from "./client.js";
import { blocksToMarkdown } from "./markdown.js";
import { NOTION_RETRY } from "./retry.js";
import type { PageToMarkdownInput, PageToMarkdownResult } from "./types.js";

/**
 * Fetch a block's children and, for any child that itself has children (e.g.
 * a nested list item), recursively fetch and attach those too — under the
 * same `children` key blocksToMarkdown/renderBlocks already know how to
 * descend into. The top-level list call already paginates internally
 * (NotionPort.listChildren), so this only adds one extra call per nested
 * block.
 */
async function fetchChildrenRecursively(notion: NotionPort, blockId: string): Promise<RawBlock[]> {
  const blocks = await notion.listChildren(blockId);
  for (const block of blocks) {
    if (!block.has_children) continue;
    const type = block.type ?? "";
    const data = (block as Record<string, unknown>)[type] as { children?: RawBlock[] } | undefined;
    const children = await fetchChildrenRecursively(notion, block.id ?? "");
    if (data) {
      data.children = children;
    } else {
      (block as Record<string, unknown>)[type] = { children };
    }
  }
  return blocks;
}

/** Raw implementation of notion.pageToMarkdown. */
export async function pageToMarkdownImpl(
  ctx: TaskContext,
  input: PageToMarkdownInput,
  deps: NotionDeps = defaultDeps,
): Promise<PageToMarkdownResult> {
  const blocks = await fetchChildrenRecursively(deps.notion, input.pageId);
  return { markdown: blocksToMarkdown(blocks), blocks: blocks.length };
}

/** Read a page's top-level blocks as markdown. */
export const pageToMarkdown = task(
  { name: "notion.pageToMarkdown", retry: NOTION_RETRY },
  pageToMarkdownImpl,
);
