// JSON-serializable DTOs for the firecrawl.* tasks (ADR-0003). No Firecrawl API
// response shape crosses a task boundary directly — client.ts maps every raw
// payload into one of these types.

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type FirecrawlFormat =
  | "markdown"
  | "html"
  | "rawHtml"
  | "links"
  | "images"
  | "summary";

/** `"crawl"` targets `/crawl`; `"batch"` targets `/batch/scrape`. */
export type FirecrawlJobKind = "crawl" | "batch";

/** `"scraping"` is the only nonterminal state; the rest are terminal. */
export type FirecrawlJobStatus = "scraping" | "completed" | "failed" | "cancelled";

export interface FirecrawlDocument {
  url: string;
  title: string;
  description: string;
  statusCode: number | null;
  markdown?: string;
  html?: string;
  rawHtml?: string;
  links?: string[];
  images?: string[];
  summary?: string;
}

export interface ScrapeOptions {
  formats?: FirecrawlFormat[];
  onlyMainContent?: boolean;
  includeTags?: string[];
  excludeTags?: string[];
  /** Serve a cached copy up to this many milliseconds old instead of a fresh crawl. */
  maxAge?: number;
}

export interface WebhookConfig {
  url: string;
  events?: Array<"started" | "page" | "completed" | "failed" | "cancelled">;
  metadata?: Record<string, string>;
}

export interface ScrapeInput extends ScrapeOptions {
  url: string;
  /** Hard cap on the returned document's combined content characters (recommended: 200_000). */
  maxContentChars: number;
}
export interface ScrapeResult {
  document: FirecrawlDocument;
  warning?: string;
}

export interface MapInput {
  url: string;
  search?: string;
  /** Maximum number of links to return. */
  limit: number;
  sitemap?: "include" | "skip" | "only";
  includeSubdomains?: boolean;
}
export interface MapLink {
  url: string;
  title: string;
  description: string;
}
export interface MapResult {
  links: MapLink[];
}

export interface SearchInput {
  query: string;
  /** Maximum number of hits to return. */
  limit: number;
  sources?: Array<"web" | "news">;
  scrapeOptions?: ScrapeOptions;
  /** Hard cap on each hit's scraped document content characters (recommended: 200_000). */
  maxContentChars: number;
}
export interface SearchHit {
  source: "web" | "news";
  url: string;
  title: string;
  description: string;
  position: number | null;
  document?: FirecrawlDocument;
}
export interface SearchResult {
  hits: SearchHit[];
  warning?: string;
}

export interface FirecrawlJobRef {
  jobId: string;
  kind: FirecrawlJobKind;
  /** Opaque absolute URL Firecrawl returns for polling this job; never rebuilt locally. */
  statusUrl: string;
}
export interface StartCrawlInput {
  url: string;
  /** Maximum number of pages the crawl may visit. */
  limit: number;
  maxDepth?: number;
  includePaths?: string[];
  excludePaths?: string[];
  allowExternalLinks?: boolean;
  scrapeOptions?: ScrapeOptions;
  webhook?: WebhookConfig;
}
export interface StartBatchScrapeInput {
  urls: string[];
  maxConcurrency?: number;
  ignoreInvalidURLs?: boolean;
  options?: ScrapeOptions;
  webhook?: WebhookConfig;
}
export interface AwaitJobInput {
  jobId: string;
}
export interface FirecrawlJobState {
  jobId: string;
  kind: FirecrawlJobKind;
  status: FirecrawlJobStatus;
  completed: number;
  total: number;
  creditsUsed: number;
  expiresAt: string;
}
export interface CancelJobInput {
  jobId: string;
}
export interface CancelJobResult {
  jobId: string;
  kind: FirecrawlJobKind;
  status: "cancelled";
}
export interface GetJobResultsInput {
  jobId: string;
  kind: FirecrawlJobKind;
  /** Opaque `nextCursor` from a previous page; when set, `jobId`/`kind` are only used for the returned job state shape. */
  cursor?: string;
  /** Hard cap on the number of documents returned in this page (recommended: 50). */
  maxResults: number;
  /** Hard cap on each returned document's combined content characters (recommended: 200_000). */
  maxContentChars: number;
}
export interface JobResultsPage {
  job: FirecrawlJobState;
  documents: FirecrawlDocument[];
  /** Opaque absolute URL for the next page, or `null` when this is the last page. Pass verbatim as the next call's `cursor`. */
  nextCursor: string | null;
}

export interface StartExtractInput {
  urls?: string[];
  prompt?: string;
  schema?: { [key: string]: JsonValue };
  enableWebSearch?: boolean;
  ignoreInvalidURLs?: boolean;
  webhook?: WebhookConfig;
}
export interface ExtractJobRef {
  jobId: string;
  /** Opaque absolute URL Firecrawl returns for polling this extraction; never rebuilt locally. */
  statusUrl: string;
  invalidURLs: string[];
}
export interface AwaitExtractInput {
  jobId: string;
  /** Hard cap on the extraction result's serialized UTF-8 bytes (recommended: 1_000_000). */
  maxOutputBytes: number;
}
export interface ExtractResult {
  jobId: string;
  status: "completed";
  data: JsonValue;
  expiresAt: string;
  sources?: Array<{ url: string; title: string }>;
}
