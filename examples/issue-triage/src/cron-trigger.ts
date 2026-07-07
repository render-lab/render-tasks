// Cron job entry point (a SEPARATE Render cron service, not the Workflow itself).
//
// Render Workflows have no built-in scheduler, so a small cron job dispatches the
// workflow on a schedule via the SDK client. Deploy this as a Render cron job with
// start command `node dist/cron-trigger.js` and env WORKFLOW_SLUG + RENDER_API_KEY.
import { Render } from "@renderinc/sdk";

async function main(): Promise<void> {
  const slug = process.env.WORKFLOW_SLUG;
  if (!slug) {
    throw new Error(
      "Set WORKFLOW_SLUG to your Workflow service slug (e.g. issue-triage).",
    );
  }

  const render = new Render();
  // runTask starts the run and waits for the result. Args are positional and
  // JSON-serializable; [{}] passes an empty TriageInput so config comes from env.
  const result = await render.workflows.runTask(`${slug}/triage.runTriage`, [{}]);
  console.log("triage.runTriage:", result.status, JSON.stringify(result.results));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
