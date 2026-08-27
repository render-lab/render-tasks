import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/pipeline.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires: GOOGLE_ACCESS_TOKEN (Gmail + Drive + Calendar scopes), ANTHROPIC_API_KEY
// (or the LLM_* gateway vars), and MEETING_QUERY. Optional: GCAL_CALENDAR_ID
// (defaults to "primary"), LLM_MODEL. This uploads a REAL Drive file and creates a
// REAL calendar event, so point it at a scratch account.
describe.skipIf(!process.env.RUN_LIVE)("meeting-prep (live)", () => {
  it("briefs real Gmail threads into a Drive file + calendar event", async () => {
    const res = await run.func(localCtx(), {});

    expect(typeof res.threads).toBe("number");
    expect(res.briefFileId).toBeTruthy();
    expect(res.briefLink).toMatch(/^https?:\/\//);
    expect(res.eventId).toBeTruthy();
    expect(res.alerted).toBe(false);
  }, 120_000);
});
