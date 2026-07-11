import { describe, expect, it } from "vitest";
import {
  extract,
  extractLinks,
  extractMetadata,
  extractTitle,
  htmlToMarkdown,
  htmlToText,
  parseSitemap,
} from "../src/html.js";

describe("extractTitle", () => {
  it("reads and decodes the title", () => {
    expect(extractTitle("<html><head><title>Ben &amp; Jerry</title></head></html>")).toBe(
      "Ben & Jerry",
    );
  });
  it("returns empty string when absent", () => {
    expect(extractTitle("<html></html>")).toBe("");
  });
});

describe("extractLinks", () => {
  it("resolves relative links against the base and de-dupes", () => {
    const html = '<a href="/a">A</a><a href="/a">A again</a><a href="https://x.com/b">B</a>';
    expect(extractLinks(html, "https://ex.com/dir/")).toEqual([
      "https://ex.com/a",
      "https://x.com/b",
    ]);
  });
  it("skips anchors, javascript, and mailto", () => {
    const html = '<a href="#top">x</a><a href="javascript:void(0)">y</a><a href="mailto:a@b.c">z</a>';
    expect(extractLinks(html)).toEqual([]);
  });
});

describe("htmlToText", () => {
  it("strips script/style and tags, decodes entities, collapses whitespace", () => {
    const html =
      "<style>.x{color:red}</style><script>evil()</script>" +
      "<h1>Title</h1><p>Hello&nbsp;<b>world</b></p><p>Second&#33;</p>";
    expect(htmlToText(html)).toBe("Title\nHello world\nSecond!");
  });
  it("turns <br> into newlines", () => {
    expect(htmlToText("a<br>b<br/>c")).toBe("a\nb\nc");
  });
});

describe("extract", () => {
  it("bundles title, text, and links", () => {
    const res = extract('<title>T</title><p>body</p><a href="/l">link text</a>', "https://ex.com");
    // title is kept out of body text; anchor text is visible text, so it stays.
    expect(res).toEqual({ title: "T", text: "body\nlink text", links: ["https://ex.com/l"] });
  });
});

describe("htmlToMarkdown", () => {
  it("maps headings, lists, emphasis, and links to markdown", () => {
    const html =
      "<style>.x{}</style><title>ignored</title>" +
      "<h1>Big</h1><h2>Small</h2>" +
      "<p>Hello <strong>bold</strong> and <em>italic</em>.</p>" +
      "<ul><li>one</li><li>two</li></ul>" +
      '<a href="/docs">Docs</a>';
    expect(htmlToMarkdown(html, "https://ex.com")).toBe(
      "# Big\n\n## Small\n\nHello **bold** and *italic*.\n\n- one\n- two\n\n[Docs](https://ex.com/docs)",
    );
  });
  it("decodes entities and keeps title out of the body", () => {
    expect(htmlToMarkdown("<title>T</title><p>Ben &amp; Jerry</p>")).toBe("Ben & Jerry");
  });
});

describe("extractMetadata", () => {
  it("parses title, description, og:*, and canonical regardless of attribute order", () => {
    const html =
      "<title>Page</title>" +
      '<meta content="A page" name="description">' +
      '<meta property="og:title" content="OG Page">' +
      '<meta property="og:image" content="https://ex.com/img.png">' +
      '<link rel="canonical" href="https://ex.com/canonical">';
    expect(extractMetadata(html)).toEqual({
      title: "Page",
      description: "A page",
      ogTitle: "OG Page",
      ogImage: "https://ex.com/img.png",
      canonical: "https://ex.com/canonical",
    });
  });
  it("omits optional fields when absent and defaults description to empty", () => {
    expect(extractMetadata("<title>Bare</title>")).toEqual({ title: "Bare", description: "" });
  });
});

describe("parseSitemap", () => {
  it("pulls and decodes <loc> entries from a urlset", () => {
    const xml =
      '<?xml version="1.0"?><urlset>' +
      "<url><loc>https://ex.com/a</loc></url>" +
      "<url><loc>https://ex.com/b?x=1&amp;y=2</loc></url>" +
      "</urlset>";
    expect(parseSitemap(xml)).toEqual(["https://ex.com/a", "https://ex.com/b?x=1&y=2"]);
  });
  it("handles a sitemapindex and returns [] for no entries", () => {
    const xml = "<sitemapindex><sitemap><loc>https://ex.com/sub.xml</loc></sitemap></sitemapindex>";
    expect(parseSitemap(xml)).toEqual(["https://ex.com/sub.xml"]);
    expect(parseSitemap("<urlset></urlset>")).toEqual([]);
  });
});
