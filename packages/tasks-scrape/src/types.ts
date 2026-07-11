// JSON-serializable DTOs for the scrape.* tasks.

export interface FetchInput {
  url: string;
  /** Optional request headers (e.g. a custom User-Agent). */
  headers?: Record<string, string>;
}

export interface FetchResult {
  /** Final URL after redirects. */
  url: string;
  status: number;
  /** True for a 2xx status. */
  ok: boolean;
  /** Value of the response's content-type header, or "". */
  contentType: string;
  /** Raw response body as text. */
  body: string;
}

export interface ExtractInput {
  /** Raw HTML to extract from. */
  html: string;
  /** Base URL used to resolve relative links to absolute ones. */
  baseUrl?: string;
}

export interface ExtractResult {
  /** Contents of <title>, or "". */
  title: string;
  /** Visible text with tags/script/style stripped and whitespace collapsed. */
  text: string;
  /** Absolute hrefs found in <a> tags, de-duplicated. */
  links: string[];
}

/** Page metadata parsed out of the document head. */
export interface PageMetadata {
  /** Contents of <title>, or "". */
  title: string;
  /** Value of <meta name="description">, or "". */
  description: string;
  /** Value of <meta property="og:title">, if present. */
  ogTitle?: string;
  /** Value of <meta property="og:image">, if present. */
  ogImage?: string;
  /** href of <link rel="canonical">, if present. */
  canonical?: string;
}

export interface ToMarkdownResult {
  /** Final URL after redirects. */
  url: string;
  /** Contents of <title>, or "". */
  title: string;
  /** Main text converted to clean markdown (RAG/agent input, not a perfect converter). */
  markdown: string;
}

export interface LinksResult {
  /** Final URL after redirects. */
  url: string;
  /** Absolute hrefs found in <a> tags, de-duplicated. */
  links: string[];
}

export interface MetadataResult extends PageMetadata {
  /** Final URL after redirects. */
  url: string;
}

export interface SitemapResult {
  /** Final URL after redirects. */
  url: string;
  /** URLs parsed from the sitemap's <loc> entries. */
  urls: string[];
}

export interface CrawlInput {
  /** URL to start the crawl from. */
  startUrl: string;
  /** Maximum number of pages to fetch. Default 10. */
  maxPages?: number;
  /** Only follow links on the same host as `startUrl`. Default true. */
  sameHost?: boolean;
  /** Optional request headers applied to every fetch (e.g. a custom User-Agent). */
  headers?: Record<string, string>;
}

export interface CrawlResult {
  /** Pages that were successfully fetched, in crawl order. */
  pages: { url: string; title: string }[];
}
