import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { runPipeline } from "../src/pipeline.js";

// Opt-in only: hits Browserbase and E2B with real credentials and bills against
// them. Never runs without RUN_LIVE=1 and explicit approval. It navigates to
// https://example.com, extracts the page text, captures a capped screenshot,
// runs the default analysis in an E2B sandbox, reads the report, then relies on
// the pipeline's `finally` to close the session and kill the sandbox.
describe.skipIf(!process.env.RUN_LIVE)("browser-code-agent live", () => {
  it(
    "runs the full browser + sandbox pipeline end to end",
    async () => {
      const result = await runPipeline(fakeCtx(), {
        url: "https://example.com",
        selector: "body",
      });
      expect(result.url).toBe("https://example.com");
      expect(result.sessionId).not.toBe("");
      expect(result.sandboxId).not.toBe("");
      expect(result.report.text.length).toBeGreaterThan(0);
      expect(result.report.truncated).toBe(false);
      expect(result.screenshot.byteCount).toBeGreaterThan(0);
      expect(result.browserClosed).toBe(true);
      expect(result.sandboxKilled).toBe(true);
    },
    180_000,
  );
});
