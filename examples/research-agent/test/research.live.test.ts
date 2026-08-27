import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { runResearchImpl } from "../src/pipeline.js";

// Opt-in only: hits Exa, Firecrawl, and the configured LLM with real credentials
// and bills against them. Never runs without RUN_LIVE=1 and explicit approval.
// dryRun stays true so nothing is written to Notion.
describe.skipIf(!process.env.RUN_LIVE)("research-agent live", () => {
  it(
    "runs the full pipeline end to end in dry-run mode",
    async () => {
      const result = await runResearchImpl(fakeCtx(), {
        topic: "Render Workflows durable execution",
        maxSources: 1,
        maxSourceChars: 4_000,
        dryRun: true,
      });
      expect(result.sourcesDiscovered).toBeGreaterThan(0);
      expect(result.sourcesRead).toBeGreaterThan(0);
      expect(result.reportChars).toBeGreaterThan(0);
      expect(result.notionUrl).toBeNull();
      expect(result.dryRun).toBe(true);
    },
    120_000,
  );
});
