import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/pipeline.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires: SENTRY_AUTH_TOKEN + SENTRY_ORG, ANTHROPIC_API_KEY (or LLM_* gateway
// vars), JIRA_BASE_URL + JIRA_EMAIL + JIRA_API_TOKEN, PAGERDUTY_ROUTING_KEY,
// DISCORD_BOT_TOKEN, plus INCIDENT_PROJECT / JIRA_PROJECT_KEY / DISCORD_CHANNEL_ID.
// Optional: SLACK_WEBHOOK_URL (unset -> digest prints to console). This files
// REAL Jira issues and may open REAL PagerDuty incidents, so point it at scratch
// projects/services.
describe.skipIf(!process.env.RUN_LIVE)("incident-response (live)", () => {
  it("triages real Sentry errors into Jira + PagerDuty + chat", async () => {
    const res = await run.func(localCtx(), {});

    expect(typeof res.errors).toBe("number");
    expect(res.issuesCreated).toBeLessThanOrEqual(res.errors);
    expect(res.paged).toBeLessThanOrEqual(res.issuesCreated);
    expect(res.details).toHaveLength(res.issuesCreated);
    for (const d of res.details) {
      expect(d.key).toMatch(/-\d+$/);
      expect(d.url).toMatch(/^https?:\/\//);
    }
  }, 120_000);
});
