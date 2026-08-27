import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifyComment, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { ListCommentsInput, ListCommentsResult } from "./types.js";

function validatePageWindow(pageSize: number | undefined, limit: number): void {
  if (pageSize !== undefined && (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100)) {
    throw new Error("notion.listComments pageSize must be an integer between 1 and 100.");
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("notion.listComments limit must be a positive integer.");
  }
}

/** Raw implementation of notion.listComments. */
export async function listCommentsImpl(
  ctx: TaskContext,
  input: ListCommentsInput,
  deps: NotionDeps = defaultDeps,
): Promise<ListCommentsResult> {
  const limit = input.limit ?? 50;
  validatePageWindow(input.pageSize, limit);
  const raw = await deps.notion.listComments({
    blockId: input.blockId,
    pageSize: input.pageSize ?? 100,
    startCursor: input.startCursor,
    limit,
  });
  return {
    comments: raw.results.map(simplifyComment),
    hasMore: raw.hasMore,
    nextCursor: raw.nextCursor,
  };
}

/** List comments for a Notion page or block. */
export const listComments = task(
  { name: "notion.listComments", retry: NOTION_RETRY },
  listCommentsImpl,
);
