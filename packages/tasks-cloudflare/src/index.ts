// @render-lab/tasks-cloudflare — durable Cloudflare tasks.
//
// Importing this module registers cloudflare.purgeCache, cloudflare.dnsUpsert,
// and cloudflare.deployWorker with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  cloudflareFetchPort,
  defaultDeps,
  type CloudflarePort,
  type CloudflareDeps,
  type FetchLike,
} from "./client.js";
export { CLOUDFLARE_RETRY } from "./retry.js";
export { purgeCache, purgeCacheImpl } from "./purgeCache.js";
export { dnsUpsert, dnsUpsertImpl } from "./dnsUpsert.js";
export { deployWorker, deployWorkerImpl } from "./deployWorker.js";
