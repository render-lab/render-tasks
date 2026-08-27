import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { scrapeImpl } from "../src/scrape.js";
import { mapImpl } from "../src/map.js";
import { searchImpl } from "../src/search.js";
import { startCrawlImpl } from "../src/startCrawl.js";
import { awaitCrawlImpl } from "../src/awaitCrawl.js";
import { cancelCrawlImpl } from "../src/cancelCrawl.js";
import { startBatchScrapeImpl } from "../src/startBatchScrape.js";
import { awaitBatchScrapeImpl } from "../src/awaitBatchScrape.js";
import { cancelBatchScrapeImpl } from "../src/cancelBatchScrape.js";
import { getJobResultsImpl } from "../src/getJobResults.js";
import { startExtractImpl } from "../src/startExtract.js";
import { awaitExtractImpl } from "../src/awaitExtract.js";
import type { FirecrawlDeps, FirecrawlPort } from "../src/client.js";
import type {
  FirecrawlDocument,
  FirecrawlJobState,
  ScrapeResult,
} from "../src/types.js";

const doc: FirecrawlDocument = {
  url: "https://example.com",
  title: "Example",
  description: "d",
  statusCode: 200,
  markdown: "# Example",
};

const jobState = (
  overrides: Partial<FirecrawlJobState> = {},
): FirecrawlJobState => ({
  jobId: "job_1",
  kind: "crawl",
  status: "completed",
  completed: 1,
  total: 1,
  creditsUsed: 1,
  expiresAt: "2026-07-14T00:00:00Z",
  ...overrides,
});

/** Full FirecrawlPort with vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<FirecrawlPort> = {}): FirecrawlPort {
  return {
    scrape: vi.fn(async () => ({ document: doc }) as ScrapeResult),
    map: vi.fn(async () => ({ links: [] })),
    search: vi.fn(async () => ({ hits: [] })),
    startCrawl: vi.fn(async () => ({
      jobId: "crawl_1",
      kind: "crawl" as const,
      statusUrl: "https://api.firecrawl.dev/v2/crawl/crawl_1",
    })),
    getJobState: vi.fn(async (kind) => jobState({ kind })),
    cancelJob: vi.fn(async (kind, jobId) => ({
      jobId,
      kind,
      status: "cancelled" as const,
    })),
    startBatchScrape: vi.fn(async () => ({
      jobId: "batch_1",
      kind: "batch" as const,
      statusUrl: "https://api.firecrawl.dev/v2/batch/scrape/batch_1",
    })),
    getJobResults: vi.fn(async (input) => ({
      job: jobState({ jobId: input.jobId, kind: input.kind, status: "scraping" }),
      documents: [doc],
      nextCursor: null,
    })),
    startExtract: vi.fn(async () => ({
      jobId: "extract_1",
      statusUrl: "https://api.firecrawl.dev/v2/extract/extract_1",
      invalidURLs: [],
    })),
    getExtract: vi.fn(async (jobId) => ({
      jobId,
      status: "completed" as const,
      data: { ok: true },
      expiresAt: "2026-07-14T00:00:00Z",
    })),
    ...overrides,
  };
}

function deps(overrides: Partial<FirecrawlPort> = {}): FirecrawlDeps {
  return { firecrawl: stubPort(overrides) };
}

describe("synchronous tasks", () => {
  it("scrapeImpl forwards the input including maxContentChars and returns the result", async () => {
    const d = deps();
    const input = {
      url: "https://example.com",
      formats: ["markdown"] as const,
      maxContentChars: 200_000,
    };
    await expect(scrapeImpl(fakeCtx(), input, d)).resolves.toEqual({ document: doc });
    expect(d.firecrawl.scrape).toHaveBeenCalledWith(input);
  });

  it("mapImpl forwards the input and returns the links", async () => {
    const d = deps({ map: vi.fn(async () => ({ links: [{ url: "u", title: "t", description: "" }] })) });
    const input = { url: "https://example.com", limit: 10 };
    await expect(mapImpl(fakeCtx(), input, d)).resolves.toEqual({
      links: [{ url: "u", title: "t", description: "" }],
    });
    expect(d.firecrawl.map).toHaveBeenCalledWith(input);
  });

  it("searchImpl forwards query, limit, and maxContentChars", async () => {
    const d = deps();
    const input = { query: "render workflows", limit: 5, maxContentChars: 200_000 };
    await expect(searchImpl(fakeCtx(), input, d)).resolves.toEqual({ hits: [] });
    expect(d.firecrawl.search).toHaveBeenCalledWith(input);
  });
});

describe("crawl lifecycle tasks", () => {
  it("startCrawlImpl delegates once and returns kind crawl", async () => {
    const d = deps();
    const input = { url: "https://example.com", limit: 10 };
    await expect(startCrawlImpl(fakeCtx(), input, d)).resolves.toMatchObject({ kind: "crawl" });
    expect(d.firecrawl.startCrawl).toHaveBeenCalledTimes(1);
    expect(d.firecrawl.startCrawl).toHaveBeenCalledWith(input);
  });

  it("awaitCrawlImpl returns a completed state", async () => {
    const d = deps({ getJobState: vi.fn(async () => jobState({ status: "completed" })) });
    await expect(awaitCrawlImpl(fakeCtx(), { jobId: "crawl_1" }, d)).resolves.toMatchObject({
      status: "completed",
    });
    expect(d.firecrawl.getJobState).toHaveBeenCalledWith("crawl", "crawl_1");
  });

  it("awaitCrawlImpl throws a progress error while scraping", async () => {
    const d = deps({ getJobState: vi.fn(async () => jobState({ status: "scraping" })) });
    await expect(awaitCrawlImpl(fakeCtx(), { jobId: "crawl_1" }, d)).rejects.toThrow(
      /Firecrawl crawl crawl_1 is still scraping/,
    );
  });

  it("awaitCrawlImpl throws a terminal error for failed and cancelled", async () => {
    for (const status of ["failed", "cancelled"] as const) {
      const d = deps({ getJobState: vi.fn(async () => jobState({ status })) });
      await expect(awaitCrawlImpl(fakeCtx(), { jobId: "crawl_1" }, d)).rejects.toThrow(
        new RegExp(`ended with status ${status}`),
      );
    }
  });

  it("cancelCrawlImpl delegates with kind crawl", async () => {
    const d = deps();
    await expect(cancelCrawlImpl(fakeCtx(), { jobId: "crawl_1" }, d)).resolves.toEqual({
      jobId: "crawl_1",
      kind: "crawl",
      status: "cancelled",
    });
    expect(d.firecrawl.cancelJob).toHaveBeenCalledWith("crawl", "crawl_1");
  });
});

describe("batch and results tasks", () => {
  it("startBatchScrapeImpl delegates and returns kind batch", async () => {
    const d = deps();
    const input = { urls: ["https://example.com"] };
    await expect(startBatchScrapeImpl(fakeCtx(), input, d)).resolves.toMatchObject({ kind: "batch" });
    expect(d.firecrawl.startBatchScrape).toHaveBeenCalledWith(input);
  });

  it("awaitBatchScrapeImpl uses kind batch and returns a completed state", async () => {
    const getJobState = vi.fn(async () => jobState({ kind: "batch", status: "completed" }));
    const d = deps({ getJobState });
    await expect(awaitBatchScrapeImpl(fakeCtx(), { jobId: "batch_1" }, d)).resolves.toMatchObject({
      status: "completed",
    });
    expect(getJobState).toHaveBeenCalledWith("batch", "batch_1");
  });

  it("awaitBatchScrapeImpl throws for scraping and terminal non-success", async () => {
    const scraping = deps({ getJobState: vi.fn(async () => jobState({ kind: "batch", status: "scraping" })) });
    await expect(awaitBatchScrapeImpl(fakeCtx(), { jobId: "batch_1" }, scraping)).rejects.toThrow(
      /is still scraping/,
    );
    const failed = deps({ getJobState: vi.fn(async () => jobState({ kind: "batch", status: "failed" })) });
    await expect(awaitBatchScrapeImpl(fakeCtx(), { jobId: "batch_1" }, failed)).rejects.toThrow(
      /ended with status failed/,
    );
  });

  it("cancelBatchScrapeImpl delegates with kind batch", async () => {
    const d = deps();
    await expect(cancelBatchScrapeImpl(fakeCtx(), { jobId: "batch_1" }, d)).resolves.toEqual({
      jobId: "batch_1",
      kind: "batch",
      status: "cancelled",
    });
    expect(d.firecrawl.cancelJob).toHaveBeenCalledWith("batch", "batch_1");
  });

  it("getJobResultsImpl forwards kind, cursor, maxResults, and maxContentChars", async () => {
    const d = deps();
    const input = {
      jobId: "batch_1",
      kind: "batch" as const,
      cursor: "https://api.firecrawl.dev/v2/batch/scrape/batch_1?cursor=abc",
      maxResults: 50,
      maxContentChars: 200_000,
    };
    await getJobResultsImpl(fakeCtx(), input, d);
    expect(d.firecrawl.getJobResults).toHaveBeenCalledWith(input);
  });

  it("getJobResultsImpl preserves an opaque nextCursor and does not require completion", async () => {
    const next = "https://api.firecrawl.dev/v2/crawl/crawl_1?cursor=xyz";
    const d = deps({
      getJobResults: vi.fn(async (input) => ({
        job: jobState({ jobId: input.jobId, kind: input.kind, status: "scraping" }),
        documents: [doc],
        nextCursor: next,
      })),
    });
    const page = await getJobResultsImpl(
      fakeCtx(),
      { jobId: "crawl_1", kind: "crawl", maxResults: 50, maxContentChars: 200_000 },
      d,
    );
    expect(page.nextCursor).toBe(next);
    expect(page.job.status).toBe("scraping");
  });
});

describe("extract lifecycle tasks", () => {
  it("startExtractImpl rejects an input with neither urls nor prompt before calling the port", async () => {
    const d = deps();
    await expect(startExtractImpl(fakeCtx(), {}, d)).rejects.toThrow(
      /requires at least one URL or a prompt/,
    );
    await expect(startExtractImpl(fakeCtx(), { urls: [] }, d)).rejects.toThrow(
      /requires at least one URL or a prompt/,
    );
    expect(d.firecrawl.startExtract).not.toHaveBeenCalled();
  });

  it("startExtractImpl delegates a valid prompt-only request", async () => {
    const d = deps();
    const input = { prompt: "extract the pricing table" };
    await expect(startExtractImpl(fakeCtx(), input, d)).resolves.toMatchObject({ jobId: "extract_1" });
    expect(d.firecrawl.startExtract).toHaveBeenCalledWith(input);
  });

  it("awaitExtractImpl returns completed data", async () => {
    const d = deps();
    await expect(
      awaitExtractImpl(fakeCtx(), { jobId: "extract_1", maxOutputBytes: 1_000_000 }, d),
    ).resolves.toMatchObject({ status: "completed", data: { ok: true } });
  });

  it("awaitExtractImpl throws a progress error while processing", async () => {
    const d = deps({
      getExtract: vi.fn(async (jobId) => ({ jobId, status: "processing" as const })),
    });
    await expect(
      awaitExtractImpl(fakeCtx(), { jobId: "extract_1", maxOutputBytes: 1_000_000 }, d),
    ).rejects.toThrow(/Firecrawl extract extract_1 is still processing/);
  });

  it("awaitExtractImpl throws the vendor error for failed and cancelled", async () => {
    for (const status of ["failed", "cancelled"] as const) {
      const d = deps({
        getExtract: vi.fn(async (jobId) => ({ jobId, status, error: "boom" })),
      });
      await expect(
        awaitExtractImpl(fakeCtx(), { jobId: "extract_1", maxOutputBytes: 1_000_000 }, d),
      ).rejects.toThrow(new RegExp(`ended with status ${status}: boom`));
    }
  });

  it("awaitExtractImpl forwards maxOutputBytes to getExtract", async () => {
    const getExtract = vi.fn(async (jobId: string) => ({
      jobId,
      status: "completed" as const,
      data: {},
      expiresAt: "",
    }));
    const d = deps({ getExtract });
    await awaitExtractImpl(fakeCtx(), { jobId: "extract_1", maxOutputBytes: 42 }, d);
    expect(getExtract).toHaveBeenCalledWith("extract_1", 42);
  });
});
