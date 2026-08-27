import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_READ_RETRY } from "./retry.js";
import type { ListDownloadsInput, ListDownloadsResult } from "./types.js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Raw implementation of browserbase.listDownloads. Returns download metadata
 * only (no bytes), filtered by optional filename/content type, paged by
 * offset/limit with explicit collection truncation metadata.
 */
export async function listDownloadsImpl(
  ctx: TaskContext,
  input: ListDownloadsInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<ListDownloadsResult> {
  const limit =
    input.limit === undefined
      ? DEFAULT_LIMIT
      : Math.min(Math.max(1, Math.trunc(input.limit)), MAX_LIMIT);
  const offset = input.offset === undefined ? 0 : Math.max(0, Math.trunc(input.offset));

  let all = await deps.browserbase.listDownloads(input);
  if (input.filename !== undefined) {
    all = all.filter((d) => d.filename === input.filename);
  }
  if (input.contentType !== undefined) {
    all = all.filter((d) => d.contentType === input.contentType);
  }

  const available = all.length;
  const downloads = all.slice(offset, offset + limit);
  return {
    sessionId: input.sessionId,
    downloads,
    page: {
      returned: downloads.length,
      available,
      limit,
      truncated: offset + downloads.length < available,
    },
  };
}

/** List session download metadata. */
export const listDownloads = task(
  { name: "browserbase.listDownloads", retry: BROWSERBASE_READ_RETRY },
  listDownloadsImpl,
);
