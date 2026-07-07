import { describe, expect, it } from "vitest";
import { extract, extractLinks, extractTitle, htmlToText } from "../src/html.js";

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
