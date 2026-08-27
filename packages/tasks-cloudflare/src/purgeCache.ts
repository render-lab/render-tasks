import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudflareDeps } from "./client.js";
import { CLOUDFLARE_RETRY } from "./retry.js";
import type { PurgeCacheInput, PurgeCacheResult } from "./types.js";

/** Raw implementation of cloudflare.purgeCache. */
export async function purgeCacheImpl(
  ctx: TaskContext,
  input: PurgeCacheInput,
  deps: CloudflareDeps = defaultDeps,
): Promise<PurgeCacheResult> {
  const { zoneId } = await deps.cloudflare.purgeCache(input);
  return { zoneId, purged: true };
}

/** Purge everything or specific files from a zone's cache. */
export const purgeCache = task(
  { name: "cloudflare.purgeCache", retry: CLOUDFLARE_RETRY },
  purgeCacheImpl,
);
