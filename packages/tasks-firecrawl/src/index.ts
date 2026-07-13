// @render-lab/tasks-firecrawl — durable Firecrawl tasks.
//
// Importing this module registers the firecrawl.* tasks (scrape, map, search,
// startCrawl, awaitCrawl, cancelCrawl, startBatchScrape, awaitBatchScrape,
// cancelBatchScrape, getJobResults, startExtract, awaitExtract) with the
// Workflows TaskRegistry as a side effect. The `./webhooks` subpath is
// registration-free and is NOT re-exported here (ADR-0017).

export * from "./types.js";
export {
  firecrawlHttpPort,
  defaultDeps,
  type FirecrawlPort,
  type FirecrawlDeps,
  type FirecrawlHttpPortOptions,
} from "./client.js";
export {
  FIRECRAWL_RETRY,
  FIRECRAWL_TRIGGER_RETRY,
  FIRECRAWL_CANCEL_RETRY,
  FIRECRAWL_AWAIT_RETRY,
} from "./retry.js";
export { scrape, scrapeImpl } from "./scrape.js";
export { map, mapImpl } from "./map.js";
export { search, searchImpl } from "./search.js";
export { startCrawl, startCrawlImpl } from "./startCrawl.js";
export { awaitCrawl, awaitCrawlImpl } from "./awaitCrawl.js";
export { cancelCrawl, cancelCrawlImpl } from "./cancelCrawl.js";
export { startBatchScrape, startBatchScrapeImpl } from "./startBatchScrape.js";
export { awaitBatchScrape, awaitBatchScrapeImpl } from "./awaitBatchScrape.js";
export { cancelBatchScrape, cancelBatchScrapeImpl } from "./cancelBatchScrape.js";
export { getJobResults, getJobResultsImpl } from "./getJobResults.js";
export { startExtract, startExtractImpl } from "./startExtract.js";
export { awaitExtract, awaitExtractImpl } from "./awaitExtract.js";
