import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/triage.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires: ANTHROPIC_API_KEY (or LLM_* gateway vars), LINEAR_API_KEY,
// LINEAR_TEAM_ID. Optional: SLACK_WEBHOOK_URL (unset -> alert prints to console).
// Files a REAL issue in the given Linear team, so point LINEAR_TEAM_ID at a
// scratch/test team.
describe.skipIf(!process.env.RUN_LIVE)("error-to-linear (live)", () => {
  it("classifies a real error and files it in Linear", async () => {
    const res = await run.func(localCtx(), {
      errorText:
        "TypeError: cannot read properties of undefined (reading 'id')\n" +
        "    at handleRequest (server.ts:42:17)",
      service: "error-to-linear-live-test",
    });

    expect(res.classified.labels.length).toBeGreaterThan(0);
    expect(res.issue.identifier).toMatch(/-\d+$/);
    expect(res.issue.url).toMatch(/^https?:\/\//);
    // `alerted` is true only when SLACK_WEBHOOK_URL is set; either way the run
    // completes, so we don't assert on it here.
  }, 60_000);
});
