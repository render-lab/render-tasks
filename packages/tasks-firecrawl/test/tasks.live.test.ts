import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { scrapeImpl } from "../src/scrape.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real FIRECRAWL_API_KEY are set.
describe.skipIf(!process.env.RUN_LIVE)("firecrawl live", () => {
  it("scrapes example.com through the default port", async () => {
    const result = await scrapeImpl(fakeCtx(), {
      url: "https://example.com",
      formats: ["markdown"],
      maxContentChars: 50_000,
    });
    expect(result.document.url).toContain("example.com");
    expect(result.document.markdown).toContain("Example Domain");
  });
});
