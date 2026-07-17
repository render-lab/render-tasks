import { describe, expect, it } from "vitest";
import { TaskRegistry } from "@renderinc/sdk/workflows";

/**
 * crawl, links, metadata, sitemap and toMarkdown all reuse the fetch logic. It
 * lives in the task-free ./fetchCore module precisely so importing one of those
 * task modules does not also evaluate fetch.js and register scrape.fetch as a
 * side effect. Regression guard for that refactor — and for the per-task subpath
 * exports it enables.
 */
describe("scrape subpath registration isolation", () => {
  it("importing crawl registers only scrape.crawl, not scrape.fetch", async () => {
    TaskRegistry.getInstance().clear();
    await import("../src/crawl.js");
    expect(TaskRegistry.getInstance().getAllTaskNames()).toEqual(["scrape.crawl"]);
  });
});
