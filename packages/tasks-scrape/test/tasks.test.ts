import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { fetchUrlImpl } from "../src/fetch.js";
import { extractImpl } from "../src/extract.js";
import { toMarkdownImpl } from "../src/toMarkdown.js";
import { extractPageLinksImpl } from "../src/links.js";
import { extractPageMetadataImpl } from "../src/metadata.js";
import { sitemapImpl } from "../src/sitemap.js";
import { crawlImpl } from "../src/crawl.js";
import type { ScrapePort } from "../src/client.js";
import type { FetchResult } from "../src/types.js";

function result(over: Partial<FetchResult> = {}): FetchResult {
  return { url: "https://ex.com", status: 200, ok: true, contentType: "text/html", body: "<p>hi</p>", ...over };
}

/** A port whose response body is chosen by URL — used to drive the crawl. */
function portByUrl(bodies: Record<string, string>): ScrapePort {
  return {
    fetch: vi.fn(async (url: string) =>
      result({ url, body: bodies[url] ?? "", ok: url in bodies, status: url in bodies ? 200 : 404 }),
    ),
  };
}

describe("fetchUrlImpl", () => {
  it("returns the result on a 2xx", async () => {
    const scrape: ScrapePort = { fetch: vi.fn(async () => result()) };
    const res = await fetchUrlImpl(fakeCtx(), { url: "https://ex.com" }, { scrape });
    expect(res.status).toBe(200);
    expect(scrape.fetch).toHaveBeenCalledWith("https://ex.com", undefined);
  });

  it("throws on 5xx and 429 so the durable retry re-runs", async () => {
    for (const status of [500, 503, 429]) {
      const scrape: ScrapePort = { fetch: vi.fn(async () => result({ status, ok: false })) };
      await expect(fetchUrlImpl(fakeCtx(), { url: "https://ex.com" }, { scrape })).rejects.toThrow(
        String(status),
      );
    }
  });

  it("returns 4xx client errors without throwing", async () => {
    const scrape: ScrapePort = { fetch: vi.fn(async () => result({ status: 404, ok: false })) };
    const res = await fetchUrlImpl(fakeCtx(), { url: "https://ex.com" }, { scrape });
    expect(res.status).toBe(404);
  });

  it("passes custom headers through to the port", async () => {
    const scrape: ScrapePort = { fetch: vi.fn(async () => result()) };
    await fetchUrlImpl(fakeCtx(), { url: "https://ex.com", headers: { "user-agent": "bot" } }, { scrape });
    expect(scrape.fetch).toHaveBeenCalledWith("https://ex.com", { "user-agent": "bot" });
  });
});

describe("extractImpl", () => {
  it("extracts title, text, and links from HTML", async () => {
    const res = await extractImpl(fakeCtx(), {
      html: '<title>Doc</title><p>content</p><a href="/next">next</a>',
      baseUrl: "https://ex.com",
    });
    expect(res).toEqual({ title: "Doc", text: "content\nnext", links: ["https://ex.com/next"] });
  });
});

describe("toMarkdownImpl", () => {
  it("fetches and converts the page to markdown", async () => {
    const scrape: ScrapePort = {
      fetch: vi.fn(async () => result({ body: "<title>Doc</title><h1>Hi</h1><p>body</p>" })),
    };
    const res = await toMarkdownImpl(fakeCtx(), { url: "https://ex.com" }, { scrape });
    expect(res).toEqual({ url: "https://ex.com", title: "Doc", markdown: "# Hi\n\nbody" });
  });

  it("propagates a 5xx as a throw so the durable retry re-runs", async () => {
    const scrape: ScrapePort = { fetch: vi.fn(async () => result({ status: 503, ok: false })) };
    await expect(toMarkdownImpl(fakeCtx(), { url: "https://ex.com" }, { scrape })).rejects.toThrow("503");
  });
});

describe("extractPageLinksImpl", () => {
  it("fetches and returns absolute links resolved against the final URL", async () => {
    const scrape: ScrapePort = {
      fetch: vi.fn(async () =>
        result({ url: "https://ex.com/dir/", body: '<a href="a">A</a><a href="/b">B</a>' }),
      ),
    };
    const res = await extractPageLinksImpl(fakeCtx(), { url: "https://ex.com/dir/" }, { scrape });
    expect(res).toEqual({ url: "https://ex.com/dir/", links: ["https://ex.com/dir/a", "https://ex.com/b"] });
  });
});

describe("extractPageMetadataImpl", () => {
  it("fetches and returns head metadata with the final URL", async () => {
    const scrape: ScrapePort = {
      fetch: vi.fn(async () =>
        result({
          body:
            "<title>T</title><meta name=\"description\" content=\"D\">" +
            '<meta property="og:title" content="OG">',
        }),
      ),
    };
    const res = await extractPageMetadataImpl(fakeCtx(), { url: "https://ex.com" }, { scrape });
    expect(res).toEqual({ url: "https://ex.com", title: "T", description: "D", ogTitle: "OG" });
  });
});

describe("sitemapImpl", () => {
  it("fetches and parses the <loc> entries", async () => {
    const scrape: ScrapePort = {
      fetch: vi.fn(async () =>
        result({
          contentType: "application/xml",
          body: "<urlset><url><loc>https://ex.com/a</loc></url><url><loc>https://ex.com/b</loc></url></urlset>",
        }),
      ),
    };
    const res = await sitemapImpl(fakeCtx(), { url: "https://ex.com/sitemap.xml" }, { scrape });
    expect(res).toEqual({ url: "https://ex.com", urls: ["https://ex.com/a", "https://ex.com/b"] });
  });
});

describe("crawlImpl", () => {
  it("does a bounded same-host BFS, deduping visited pages", async () => {
    const scrape = portByUrl({
      "https://ex.com/": '<title>Home</title><a href="/a">A</a><a href="/b">B</a><a href="https://other.com/x">X</a>',
      "https://ex.com/a": '<title>A</title><a href="/">Home</a>',
      "https://ex.com/b": "<title>B</title>",
    });
    const res = await crawlImpl(fakeCtx(), { startUrl: "https://ex.com/" }, { scrape });
    expect(res.pages).toEqual([
      { url: "https://ex.com/", title: "Home" },
      { url: "https://ex.com/a", title: "A" },
      { url: "https://ex.com/b", title: "B" },
    ]);
    // other.com was skipped (sameHost default), and "/" was visited only once.
    expect(scrape.fetch).toHaveBeenCalledTimes(3);
  });

  it("honors maxPages", async () => {
    const scrape = portByUrl({
      "https://ex.com/": '<title>Home</title><a href="/a">A</a><a href="/b">B</a>',
      "https://ex.com/a": "<title>A</title>",
      "https://ex.com/b": "<title>B</title>",
    });
    const res = await crawlImpl(fakeCtx(), { startUrl: "https://ex.com/", maxPages: 2 }, { scrape });
    expect(res.pages.map((p) => p.url)).toEqual(["https://ex.com/", "https://ex.com/a"]);
  });

  it("follows off-host links when sameHost is false", async () => {
    const scrape = portByUrl({
      "https://ex.com/": '<title>Home</title><a href="https://other.com/x">X</a>',
      "https://other.com/x": "<title>X</title>",
    });
    const res = await crawlImpl(fakeCtx(), { startUrl: "https://ex.com/", sameHost: false }, { scrape });
    expect(res.pages.map((p) => p.url)).toEqual(["https://ex.com/", "https://other.com/x"]);
  });
});
