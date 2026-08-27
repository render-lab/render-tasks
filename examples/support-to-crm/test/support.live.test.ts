import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/pipeline.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires: ANTHROPIC_API_KEY (or LLM_* gateway vars), INTERCOM_ACCESS_TOKEN,
// HUBSPOT_ACCESS_TOKEN, SUPPORT_CONVERSATION_ID (a real conversation), and
// SUPPORT_CONTACT_EMAIL. Optional: SLACK_WEBHOOK_URL (unset -> alert prints to
// console). This upserts a REAL HubSpot contact and logs a note, so point
// SUPPORT_CONTACT_EMAIL at a scratch/test contact.
describe.skipIf(!process.env.RUN_LIVE)("support-to-crm (live)", () => {
  it("summarizes a real conversation and syncs it to HubSpot", async () => {
    const res = await run.func(localCtx(), {});

    expect(res.conversationId.length).toBeGreaterThan(0);
    expect(res.contactId.length).toBeGreaterThan(0);
    expect(res.summary.length).toBeGreaterThan(0);
    // `alerted` is true only when SLACK_WEBHOOK_URL is set; either way the run
    // completes, so we don't assert on it here.
  }, 60_000);
});
