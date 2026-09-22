import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type NotionDeps, type NotionPort, type RawBlock } from "./client.js";
import { blocksToMarkdown } from "./markdown.js";
import { NOTION_RETRY } from "./retry.js";
import type { PageToMarkdownInput, PageToMarkdownResult } from "./types.js";

/**
 * Block types whose children blocksToMarkdown actually renders (nested list
 * items, and a table's rows). Other has_children types — toggle, callout,
 * column_list/column, synced_block, child_page, child_database — render from
 * their own block alone, so fetching their children would just walk an
 * unrelated block tree (e.g. an entire sub-page) and discard the result.
 */
const RECURSABLE_TYPES = new Set(["bulleted_list_item", "numbered_list_item", "to_do", "table"]);

/** Hard stop on nesting depth: caps pathological or (in theory) cyclic trees. */
const MAX_NESTING_DEPTH = 8;

/**
 * Fetch a block's children and, for any child whose children
 * blocksToMarkdown actually renders (see RECURSABLE_TYPES), recursively fetch
 * and attach those too — under the same `children` key
 * blocksToMarkdown/renderBlocks already know how to descend into. The
 * top-level list call already paginates internally (NotionPort.listChildren),
 * so this only adds one extra call per nested block.
 */
async function fetchChildrenRecursively(
  notion: NotionPort,
  blockId: string,
  depth = 0,
): Promise<RawBlock[]> {
  const blocks = await notion.listChildren(blockId);
  if (depth >= MAX_NESTING_DEPTH) return blocks;
  for (const block of blocks) {
    const type = block.type ?? "";
    if (!block.has_children || !block.id || !RECURSABLE_TYPES.has(type)) continue;
    const data = (block as Record<string, unknown>)[type] as { children?: RawBlock[] } | undefined;
    const children = await fetchChildrenRecursively(notion, block.id, depth + 1);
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

/**
 * Read a page's blocks as markdown: top-level blocks, plus nested list items
 * and table rows fetched recursively (see RECURSABLE_TYPES).
 */
export const pageToMarkdown = task(
  { name: "notion.pageToMarkdown", retry: NOTION_RETRY },
  pageToMarkdownImpl,
);
