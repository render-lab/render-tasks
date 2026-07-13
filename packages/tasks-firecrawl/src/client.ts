import { createHttpClient, throwIfNotOk, type FetchLike } from "@render-lab/tasks-core";
import type {
  CancelJobResult,
  ExtractJobRef,
  ExtractResult,
  FirecrawlDocument,
  FirecrawlJobKind,
  FirecrawlJobRef,
  FirecrawlJobState,
  GetJobResultsInput,
  JobResultsPage,
  JsonValue,
  MapInput,
  MapLink,
  MapResult,
  ScrapeInput,
  ScrapeResult,
  SearchHit,
  SearchInput,
  SearchResult,
  StartBatchScrapeInput,
  StartCrawlInput,
  StartExtractInput,
} from "./types.js";

export type { FetchLike };

const BASE_URL = "https://api.firecrawl.dev/v2";

/**
 * The slice of Firecrawl v2 the tasks need. Impls depend on this port so they
 * can be unit-tested with a fake; the default implementation calls Firecrawl
 * directly over `fetch` (ADR-0005 — the vendor SDK's own retry/poll/paginate
 * would hide durable-task-visible attempts). Every method returns a
 * JSON-serializable DTO — never a raw Firecrawl API response.
 */
export interface FirecrawlPort {
  scrape(input: ScrapeInput): Promise<ScrapeResult>;
  map(input: MapInput): Promise<MapResult>;
  search(input: SearchInput): Promise<SearchResult>;
  startCrawl(input: StartCrawlInput): Promise<FirecrawlJobRef>;
  getJobState(kind: FirecrawlJobKind, jobId: string): Promise<FirecrawlJobState>;
  cancelJob(kind: FirecrawlJobKind, jobId: string): Promise<CancelJobResult>;
  startBatchScrape(input: StartBatchScrapeInput): Promise<FirecrawlJobRef>;
  getJobResults(input: GetJobResultsInput): Promise<JobResultsPage>;
  startExtract(input: StartExtractInput): Promise<ExtractJobRef>;
  getExtract(
    jobId: string,
    maxOutputBytes: number,
  ): Promise<
    | { jobId: string; status: "processing" }
    | { jobId: string; status: "failed" | "cancelled"; error: string }
    | ExtractResult
  >;
}

export interface FirecrawlDeps {
  firecrawl: FirecrawlPort;
}

export interface FirecrawlHttpPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

/** `"crawl"` targets `/crawl`; `"batch"` targets Firecrawl's `/batch/scrape`. */
function kindPath(kind: FirecrawlJobKind): string {
  switch (kind) {
    case "crawl":
      return "crawl";
    case "batch":
      return "batch/scrape";
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

/** Flatten a raw Firecrawl document (top-level formats + nested `metadata`) into our DTO. */
function toFirecrawlDocument(raw: any): FirecrawlDocument {
  const meta = raw?.metadata ?? {};
  const document: FirecrawlDocument = {
    url: meta.sourceURL ?? meta.url ?? raw?.url ?? "",
    title: meta.title ?? "",
    description: meta.description ?? "",
    statusCode: typeof meta.statusCode === "number" ? meta.statusCode : null,
  };
  if (typeof raw?.markdown === "string") document.markdown = raw.markdown;
  if (typeof raw?.html === "string") document.html = raw.html;
  if (typeof raw?.rawHtml === "string") document.rawHtml = raw.rawHtml;
  if (Array.isArray(raw?.links)) document.links = raw.links;
  if (Array.isArray(raw?.images)) document.images = raw.images;
  if (typeof raw?.summary === "string") document.summary = raw.summary;
  return document;
}

/** Sum of every string-content field returned for a document — the budget `maxContentChars` bounds. */
function documentContentChars(document: FirecrawlDocument): number {
  return (
    document.title.length +
    document.description.length +
    (document.markdown?.length ?? 0) +
    (document.html?.length ?? 0) +
    (document.rawHtml?.length ?? 0) +
    (document.summary?.length ?? 0) +
    (document.links?.reduce((total, link) => total + link.length, 0) ?? 0) +
    (document.images?.reduce((total, image) => total + image.length, 0) ?? 0)
  );
}

/** Throw once a document's content exceeds its per-call character budget. */
function assertWithinContentBudget(document: FirecrawlDocument, maxContentChars: number): void {
  const chars = documentContentChars(document);
  if (chars > maxContentChars) {
    throw new Error(
      `Firecrawl document ${document.url || "(unknown url)"} is ${chars} characters, ` +
        `exceeding maxContentChars ${maxContentChars}. Reduce maxResults or maxContentChars.`,
    );
  }
}

/** Throw once a JSON extraction result exceeds its serialized UTF-8 byte budget. */
function assertWithinOutputBudget(data: JsonValue, maxOutputBytes: number): void {
  const bytes = Buffer.byteLength(JSON.stringify(data), "utf8");
  if (bytes > maxOutputBytes) {
    throw new Error(
      `Firecrawl extraction result is ${bytes} bytes, exceeding maxOutputBytes ${maxOutputBytes}. ` +
        `Reduce the extraction schema or maxOutputBytes.`,
    );
  }
}

function toJobState(kind: FirecrawlJobKind, jobId: string, raw: any): FirecrawlJobState {
  return {
    jobId,
    kind,
    status: raw?.status ?? "scraping",
    completed: raw?.completed ?? 0,
    total: raw?.total ?? 0,
    creditsUsed: raw?.creditsUsed ?? 0,
    expiresAt: raw?.expiresAt ?? "",
  };
}

/**
 * Default Firecrawl port backed by direct `fetch` against Firecrawl v2
 * (`https://api.firecrawl.dev/v2`).
 *
 * `FIRECRAWL_API_KEY` is read lazily inside the auth callback (never at
 * import), so constructing the port never throws — only the first call does
 * (ADR-0007). A non-2xx response throws so the durable task retry fires
 * (ADR-0005); vendor-side retries do not exist for raw `fetch`. Pagination
 * cursors and job-ref `statusUrl`s are opaque absolute URLs Firecrawl hands
 * back — this port never reconstructs them, only follows or forwards them.
 */
export function firecrawlHttpPort(opts: FirecrawlHttpPortOptions = {}): FirecrawlPort {
  const env = opts.env ?? process.env;
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);

  const apiKey = (): string => {
    const key = env.FIRECRAWL_API_KEY;
    if (!key) {
      throw new Error(
        "FIRECRAWL_API_KEY is required for the firecrawl.* tasks.",
      );
    }
    return key;
  };

  const authHeaders = (): Record<string, string> => ({
    authorization: `Bearer ${apiKey()}`,
  });

  const { call } = createHttpClient({
    baseUrl: BASE_URL,
    auth: authHeaders,
    label: "Firecrawl API",
    fetchImpl: doFetch,
  });

  /** GET an opaque absolute URL verbatim — never re-derive it from `baseUrl` + a path. */
  async function callAbsolute(url: string): Promise<any> {
    const res = await doFetch(url, {
      method: "GET",
      headers: {
        "content-type": "application/json",
        ...authHeaders(),
      },
    });
    await throwIfNotOk(res, `Firecrawl API ${url}`);
    return res.json();
  }

  /**
   * DELETE with the injected `FetchLike` used directly so a `404` (job
   * already finished or expired) can be normalized to an already-resolved
   * cancellation instead of falling through to the generic error throw.
   */
  async function callDelete(path: string): Promise<{ status: "cancelled" }> {
    const res = await doFetch(`${BASE_URL}${path}`, {
      method: "DELETE",
      headers: {
        "content-type": "application/json",
        ...authHeaders(),
      },
    });
    if (res.status === 404) {
      return { status: "cancelled" };
    }
    await throwIfNotOk(res, `Firecrawl API ${path}`);
    return { status: "cancelled" };
  }

  /** Fetch one job status/results page: the job path, or the opaque `next` cursor verbatim. */
  async function getJobPage(kind: FirecrawlJobKind, jobId: string, next?: string): Promise<any> {
    return next ? callAbsolute(next) : call(`/${kindPath(kind)}/${jobId}`);
  }

  return {
    async scrape(input) {
      const { url, maxContentChars, ...options } = input;
      const data = await call("/scrape", { method: "POST", body: { url, ...options } });
      const document = toFirecrawlDocument(data?.data ?? data);
      assertWithinContentBudget(document, maxContentChars);
      const warning = data?.warning ?? data?.data?.warning;
      return warning ? { document, warning } : { document };
    },

    async map(input) {
      const data = await call("/map", { method: "POST", body: input });
      const rawLinks: any[] = Array.isArray(data?.links) ? data.links : [];
      const links: MapLink[] = rawLinks.map((raw) =>
        typeof raw === "string"
          ? { url: raw, title: "", description: "" }
          : {
              url: raw?.url ?? "",
              title: raw?.title ?? "",
              description: raw?.description ?? "",
            },
      );
      return { links };
    },

    async search(input) {
      const { maxContentChars, ...body } = input;
      const data = await call("/search", { method: "POST", body });
      const groups: Array<{ source: "web" | "news"; items: any[] }> = Array.isArray(data?.data)
        ? [{ source: "web", items: data.data }]
        : [
            { source: "web", items: data?.data?.web ?? [] },
            { source: "news", items: data?.data?.news ?? [] },
          ];

      const hits: SearchHit[] = [];
      for (const group of groups) {
        group.items.forEach((raw: any, index: number) => {
          const hit: SearchHit = {
            source: group.source,
            url: raw?.url ?? "",
            title: raw?.title ?? "",
            description: raw?.description ?? "",
            position: typeof raw?.position === "number" ? raw.position : index + 1,
          };
          if (raw && (raw.markdown || raw.html || raw.rawHtml || raw.summary || raw.metadata)) {
            const document = toFirecrawlDocument(raw);
            assertWithinContentBudget(document, maxContentChars);
            hit.document = document;
          }
          hits.push(hit);
        });
      }
      return data?.warning ? { hits, warning: data.warning } : { hits };
    },

    async startCrawl(input) {
      const data = await call("/crawl", { method: "POST", body: input });
      return { jobId: data?.id ?? "", kind: "crawl", statusUrl: data?.url ?? "" };
    },

    async getJobState(kind, jobId) {
      const data = await getJobPage(kind, jobId);
      return toJobState(kind, jobId, data);
    },

    async cancelJob(kind, jobId) {
      await callDelete(`/${kindPath(kind)}/${jobId}`);
      return { jobId, kind, status: "cancelled" };
    },

    async startBatchScrape(input) {
      const data = await call("/batch/scrape", { method: "POST", body: input });
      return { jobId: data?.id ?? "", kind: "batch", statusUrl: data?.url ?? "" };
    },

    async getJobResults(input) {
      const raw = await getJobPage(input.kind, input.jobId, input.cursor);
      const rawDocuments: any[] = Array.isArray(raw?.data) ? raw.data : [];
      const documents = rawDocuments.slice(0, input.maxResults).map(toFirecrawlDocument);
      for (const document of documents) {
        assertWithinContentBudget(document, input.maxContentChars);
      }
      return {
        job: toJobState(input.kind, input.jobId, raw),
        documents,
        nextCursor: raw?.next ?? null,
      };
    },

    async startExtract(input) {
      const data = await call("/extract", { method: "POST", body: input });
      return {
        jobId: data?.id ?? "",
        statusUrl: data?.url ?? "",
        invalidURLs: Array.isArray(data?.invalidURLs) ? data.invalidURLs : [],
      };
    },

    async getExtract(jobId, maxOutputBytes) {
      const data = await call(`/extract/${jobId}`);
      const status = data?.status ?? "processing";
      if (status === "processing") {
        return { jobId, status: "processing" };
      }
      if (status === "failed" || status === "cancelled") {
        return { jobId, status, error: data?.error ?? "" };
      }
      assertWithinOutputBudget(data?.data ?? null, maxOutputBytes);
      return {
        jobId,
        status: "completed",
        data: data?.data ?? null,
        expiresAt: data?.expiresAt ?? "",
        ...(Array.isArray(data?.sources) ? { sources: data.sources } : {}),
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: FirecrawlDeps = { firecrawl: firecrawlHttpPort() };
