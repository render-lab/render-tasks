// Cron job entry point (a SEPARATE Render cron service, not the Workflow itself).
// Render Workflows have no built-in scheduler, so this cron job dispatches the
// workflow on a schedule via @render-lab/triggers — the periodic sweep that
// merges any newly-green MRs. Deploy as a Render cron job (start:
// node dist/cron-trigger.js) with WORKFLOW_SLUG + RENDER_API_KEY set; CRON_TASK /
// CRON_INPUT override the task and its args (defaults below).
import { runCron } from "@render-lab/triggers";

runCron({ task: process.env.CRON_TASK ?? "mergeTrain.run" })
  .then((r) => {
    console.log(`dispatched ${r.runId}: ${r.status}`);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
