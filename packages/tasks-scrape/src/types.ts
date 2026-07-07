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
