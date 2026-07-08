import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudflareDeps } from "./client.js";
import { CLOUDFLARE_RETRY } from "./retry.js";
import type { PurgeCacheInput, PurgeCacheResult } from "./types.js";

/** Raw implementation of cloudflare.purgeCache. */
export async function purgeCacheImpl(
  input: PurgeCacheInput,
  deps: CloudflareDeps = defaultDeps,
): Promise<PurgeCacheResult> {
  const { zoneId } = await deps.cloudflare.purgeCache(input);
  return { zoneId, purged: true };
}

/** cloudflare.purgeCache — purge everything or specific files from a zone's cache. */
export const purgeCache = task(
  { name: "cloudflare.purgeCache", retry: CLOUDFLARE_RETRY },
  purgeCacheImpl,
);
