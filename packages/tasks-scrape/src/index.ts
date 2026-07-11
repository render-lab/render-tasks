// @render-lab/tasks-scrape — durable web-scrape tasks.
//
// Importing this module registers scrape.fetch, scrape.extract, scrape.toMarkdown,
// scrape.extractLinks, scrape.extractMetadata, scrape.sitemap, and scrape.crawl with
// the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  fetchPort,
  defaultDeps,
  type ScrapePort,
  type ScrapeDeps,
  type FetchLike,
} from "./client.js";
export {
  extract,
  extractTitle,
  extractLinks,
  htmlToText,
  htmlToMarkdown,
  extractMetadata,
  parseSitemap,
} from "./html.js";
export { SCRAPE_RETRY } from "./retry.js";
export { fetchUrl, fetchUrlImpl } from "./fetch.js";
export { extractContent, extractImpl } from "./extract.js";
export { toMarkdown, toMarkdownImpl } from "./toMarkdown.js";
export { extractPageLinks, extractPageLinksImpl } from "./links.js";
export { extractPageMetadata, extractPageMetadataImpl } from "./metadata.js";
export { sitemap, sitemapImpl } from "./sitemap.js";
export { crawl, crawlImpl } from "./crawl.js";
