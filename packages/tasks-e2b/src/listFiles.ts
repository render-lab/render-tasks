import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_READ_RETRY } from "./retry.js";
import type { ListFilesInput, ListFilesResult } from "./types.js";

/** Default and maximum number of directory entries returned. */
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1_000;

/**
 * Raw implementation of e2b.listFiles. Lists a directory and returns at most
 * `limit` entries (default 100, capped at 1,000), with collection metadata that
 * reports how many entries the directory actually has and whether the page was
 * truncated.
 */
export async function listFilesImpl(
  ctx: TaskContext,
  input: ListFilesInput,
  deps: E2BDeps = defaultDeps,
): Promise<ListFilesResult> {
  const limit = Math.min(Math.max(input.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const all = await deps.e2b.listFiles(input.sandboxId, input.path);
  const entries = all.slice(0, limit);
  return {
    sandboxId: input.sandboxId,
    entries,
    page: {
      returned: entries.length,
      available: all.length,
      limit,
      truncated: entries.length < all.length,
    },
  };
}

/** List a sandbox directory with a bounded page of entries. */
export const listFiles = task(
  { name: "e2b.listFiles", retry: E2B_READ_RETRY },
  listFilesImpl,
);
