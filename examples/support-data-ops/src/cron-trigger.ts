// Cron job entry point (a SEPARATE Render cron service, not the Workflow itself).
// Render Workflows have no built-in scheduler, so this cron job dispatches ONE
// supportDataOps.run on a schedule via @render-lab/triggers. Deploy as a Render
// cron job (start: node dist/cron-trigger.js) with WORKFLOW_SLUG + RENDER_API_KEY
// set. Each dispatch reconciles one incremental-export page; the workflow returns
// the next cursor. This helper does NOT loop pages — schedule cadence, not a
// loop here, drives how far the stream advances.
import { randomUUID } from "node:crypto";
import { runCron } from "@render-lab/triggers";

// Fresh idempotency key per dispatch; reused inside the run as the Snowflake
// request ID so a retried run dedupes rather than double-inserting.
const runId = randomUUID();
// Start at least 60s in the past so Zendesk's incremental export never rejects a
// start_time that is too close to now.
const startTime = Math.floor(Date.now() / 1000) - 60;

runCron({
  task: process.env.CRON_TASK ?? "supportDataOps.run",
  args: [{ runId, startTime }],
})
  .then((r) => {
    console.log(`dispatched ${r.runId}: ${r.status}`);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
