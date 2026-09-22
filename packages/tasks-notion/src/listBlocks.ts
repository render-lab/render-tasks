import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifyBlock, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { ListBlocksInput, ListBlocksResult } from "./types.js";

function validateLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("notion.listBlocks limit must be a positive integer.");
  }
}

/** Raw implementation of notion.listBlocks: top-level blocks with ids and plain text. */
export async function listBlocksImpl(
  ctx: TaskContext,
  input: ListBlocksInput,
  deps: NotionDeps = defaultDeps,
): Promise<ListBlocksResult> {
  const limit = input.limit ?? 200;
  validateLimit(limit);
  const raw = await deps.notion.listBlocks({
    pageId: input.pageId,
    pageSize: Math.min(100, limit),
    startCursor: input.startCursor,
    limit,
  });
  return {
    blocks: raw.results.map(simplifyBlock),
    hasMore: raw.hasMore,
    nextCursor: raw.nextCursor,
  };
}

/** Top-level blocks of a page with ids, for anchoring comments to passages. */
export const listBlocks = task({ name: "notion.listBlocks", retry: NOTION_RETRY }, listBlocksImpl);
