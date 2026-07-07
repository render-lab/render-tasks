import { describe, expect, it, vi } from "vitest";
import { fetchUrlImpl } from "../src/fetch.js";
import { extractImpl } from "../src/extract.js";
import type { ScrapePort } from "../src/client.js";
import type { FetchResult } from "../src/types.js";

function result(over: Partial<FetchResult> = {}): FetchResult {
  return { url: "https://ex.com", status: 200, ok: true, contentType: "text/html", body: "<p>hi</p>", ...over };
}

describe("fetchUrlImpl", () => {
  it("returns the result on a 2xx", async () => {
    const scrape: ScrapePort = { fetch: vi.fn(async () => result()) };
    const res = await fetchUrlImpl({ url: "https://ex.com" }, { scrape });
    expect(res.status).toBe(200);
    expect(scrape.fetch).toHaveBeenCalledWith("https://ex.com", undefined);
  });

  it("throws on 5xx and 429 so the durable retry re-runs", async () => {
    for (const status of [500, 503, 429]) {
      const scrape: ScrapePort = { fetch: vi.fn(async () => result({ status, ok: false })) };
      await expect(fetchUrlImpl({ url: "https://ex.com" }, { scrape })).rejects.toThrow(
        String(status),
      );
    }
  });

  it("returns 4xx client errors without throwing", async () => {
    const scrape: ScrapePort = { fetch: vi.fn(async () => result({ status: 404, ok: false })) };
    const res = await fetchUrlImpl({ url: "https://ex.com" }, { scrape });
    expect(res.status).toBe(404);
  });

  it("passes custom headers through to the port", async () => {
    const scrape: ScrapePort = { fetch: vi.fn(async () => result()) };
    await fetchUrlImpl({ url: "https://ex.com", headers: { "user-agent": "bot" } }, { scrape });
    expect(scrape.fetch).toHaveBeenCalledWith("https://ex.com", { "user-agent": "bot" });
  });
});

describe("extractImpl", () => {
  it("extracts title, text, and links from HTML", async () => {
    const res = await extractImpl({
      html: '<title>Doc</title><p>content</p><a href="/next">next</a>',
      baseUrl: "https://ex.com",
    });
    expect(res).toEqual({ title: "Doc", text: "content\nnext", links: ["https://ex.com/next"] });
  });
});
