// @render-lab/tasks-scrape — durable web-scrape tasks.
//
// Importing this module registers scrape.fetch and scrape.extract with the
// Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  fetchPort,
  defaultDeps,
  type ScrapePort,
  type ScrapeDeps,
  type FetchLike,
} from "./client.js";
export { extract, extractTitle, extractLinks, htmlToText } from "./html.js";
export { SCRAPE_RETRY } from "./retry.js";
export { fetchUrl, fetchUrlImpl } from "./fetch.js";
export { extractContent, extractImpl } from "./extract.js";
