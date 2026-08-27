import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { enrichDocument } from "../src/enrich.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires: SANITY_PROJECT_ID, SANITY_DATASET, SANITY_API_TOKEN, a real
// CMS_ENRICH_DOCUMENT_ID, and ANTHROPIC_API_KEY (or LLM_* gateway vars). Runs in
// dry-run so it reads + summarizes a real document without writing back.
describe.skipIf(!process.env.RUN_LIVE)("cms-content-enrich (live)", () => {
  it("reads a real Sanity document and generates a summary", async () => {
    const documentId = process.env.CMS_ENRICH_DOCUMENT_ID;
    expect(documentId, "set CMS_ENRICH_DOCUMENT_ID to a real document").toBeTruthy();

    const res = await enrichDocument.func(localCtx(), { documentId, dryRun: true });

    expect(res.documentId).toBe(documentId);
    expect(res.applied).toBe(false);
    // summary is null only when the source field is empty.
    if (res.summary !== null) {
      expect(typeof res.summary).toBe("string");
      expect(res.summary.length).toBeGreaterThan(0);
    }
  }, 60_000);
});
