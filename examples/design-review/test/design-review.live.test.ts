import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/pipeline.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires: FIGMA_TOKEN + a scratch DESIGN_FILE_KEY, ANTHROPIC_API_KEY (or LLM_*
// gateway vars). Optional: SLACK_WEBHOOK_URL (unset -> the digest prints to
// console).
//
// WARNING: with postBack enabled (DESIGN_POST_BACK=1 or { postBack: true }) this
// writes a REAL comment into the Figma file. Point DESIGN_FILE_KEY at a scratch
// file you own. Left read-only by default here.
describe.skipIf(!process.env.RUN_LIVE)("design-review (live)", () => {
  it("reviews a real Figma file and returns a result shape", async () => {
    const res = await run.func(localCtx(), { postBack: false });

    expect(typeof res.fileKey).toBe("string");
    expect(typeof res.fileName).toBe("string");
    expect(typeof res.components).toBe("number");
    expect(typeof res.styles).toBe("number");
    expect(typeof res.openComments).toBe("number");
    expect(res.critiqueExcerpt.length).toBeGreaterThan(0);
    expect(res.posted).toBe(false);
    expect(typeof res.alerted).toBe("boolean");
  }, 120_000);
});
