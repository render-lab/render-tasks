import { describe, expect, it, vi } from "vitest";
import { firecrawlHttpPort } from "../src/client.js";
import type { FetchLike } from "@render-lab/tasks-core";

describe("firecrawlHttpPort", () => {
  it("starts a crawl through Firecrawl v2 with lazy bearer auth", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        success: true,
        id: "crawl_1",
        url: "https://api.firecrawl.dev/v2/crawl/crawl_1",
      }),
    })) as FetchLike;
    const port = firecrawlHttpPort({
      fetchImpl,
      env: { FIRECRAWL_API_KEY: "fc_test" },
    });

    await expect(
      port.startCrawl({
        url: "https://example.com",
        limit: 10,
        scrapeOptions: { formats: ["markdown"] },
      }),
    ).resolves.toEqual({
      jobId: "crawl_1",
      kind: "crawl",
      statusUrl: "https://api.firecrawl.dev/v2/crawl/crawl_1",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.firecrawl.dev/v2/crawl",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer fc_test",
        }),
      }),
    );
  });

  it("reads FIRECRAWL_API_KEY lazily and throws only on the first port call", async () => {
    const fetchImpl = vi.fn() as unknown as FetchLike;
    const port = firecrawlHttpPort({ fetchImpl, env: {} });

    // Building the port must not read the credential.
    expect(fetchImpl).not.toHaveBeenCalled();

    await expect(
      port.scrape({ url: "https://example.com", maxContentChars: 1_000 }),
    ).rejects.toThrow(/FIRECRAWL_API_KEY/);
    // The missing-credential error fires before any network call.
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('gets job state for a crawl via GET "/crawl/{id}"', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        success: true,
        status: "completed",
        completed: 3,
        total: 3,
        creditsUsed: 3,
        expiresAt: "2026-07-14T00:00:00Z",
        data: [],
      }),
    })) as FetchLike;
    const port = firecrawlHttpPort({
      fetchImpl,
      env: { FIRECRAWL_API_KEY: "fc_test" },
    });

    await expect(port.getJobState("crawl", "crawl_1")).resolves.toEqual({
      jobId: "crawl_1",
      kind: "crawl",
      status: "completed",
      completed: 3,
      total: 3,
      creditsUsed: 3,
      expiresAt: "2026-07-14T00:00:00Z",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.firecrawl.dev/v2/crawl/crawl_1",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("treats a batch results cursor as an opaque absolute URL and does not rebuild it", async () => {
    const nextUrl =
      "https://api.firecrawl.dev/v2/batch/scrape/batch_1?cursor=abc123";
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        success: true,
        status: "scraping",
        completed: 5,
        total: 10,
        creditsUsed: 5,
        expiresAt: "2026-07-14T00:00:00Z",
        next: null,
        data: [],
      }),
    })) as FetchLike;
    const port = firecrawlHttpPort({
      fetchImpl,
      env: { FIRECRAWL_API_KEY: "fc_test" },
    });

    await port.getJobResults({
      jobId: "batch_1",
      kind: "batch",
      cursor: nextUrl,
      maxResults: 50,
      maxContentChars: 200_000,
    });

    // Called exactly once, with the cursor verbatim — a rebuilt URL would be
    // the job path with no query string, not this exact opaque URL.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      nextUrl,
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("normalizes a 404 cancel response to status cancelled", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 404,
      text: async () => "not found",
      json: async () => ({}),
    })) as FetchLike;
    const port = firecrawlHttpPort({
      fetchImpl,
      env: { FIRECRAWL_API_KEY: "fc_test" },
    });

    await expect(port.cancelJob("crawl", "crawl_1")).resolves.toEqual({
      jobId: "crawl_1",
      kind: "crawl",
      status: "cancelled",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.firecrawl.dev/v2/crawl/crawl_1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("throws when a scraped document exceeds maxContentChars", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        success: true,
        data: {
          markdown: "x".repeat(50),
          metadata: {
            title: "t",
            description: "d",
            statusCode: 200,
            sourceURL: "https://example.com",
          },
        },
      }),
    })) as FetchLike;
    const port = firecrawlHttpPort({
      fetchImpl,
      env: { FIRECRAWL_API_KEY: "fc_test" },
    });

    await expect(
      port.scrape({ url: "https://example.com", maxContentChars: 10 }),
    ).rejects.toThrow(/Reduce maxResults or maxContentChars/);
  });

  it("counts links and images toward maxContentChars", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        success: true,
        data: {
          links: ["12345"],
          images: ["67890"],
          metadata: {
            title: "",
            description: "",
            statusCode: 200,
            sourceURL: "https://example.com",
          },
        },
      }),
    })) as FetchLike;
    const port = firecrawlHttpPort({
      fetchImpl,
      env: { FIRECRAWL_API_KEY: "fc_test" },
    });

    await expect(
      port.scrape({ url: "https://example.com", maxContentChars: 9 }),
    ).rejects.toThrow(/Reduce maxResults or maxContentChars/);
  });

  it("throws when extraction data exceeds maxOutputBytes", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        success: true,
        status: "completed",
        data: { text: "x".repeat(100) },
        expiresAt: "2026-07-14T00:00:00Z",
      }),
    })) as FetchLike;
    const port = firecrawlHttpPort({
      fetchImpl,
      env: { FIRECRAWL_API_KEY: "fc_test" },
    });

    await expect(port.getExtract("extract_1", 10)).rejects.toThrow(
      /Reduce the extraction schema or maxOutputBytes/,
    );
  });
});
