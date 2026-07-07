// Web service entry point: the on-demand + webhook trigger for this workflow.
// Deploy as a Render web service (start: node dist/trigger-server.js).
//
// Config from env: WORKFLOW_SLUG + RENDER_API_KEY (dispatch), DISPATCH_TOKEN
// (bearer for POST /tasks/:task), GITHUB_WEBHOOK_SECRET (POST /webhooks/github),
// PORT (set by Render). Only dispatch credentials live here — the vendor keys
// (ANTHROPIC_API_KEY, …) belong to the Workflow service, not this one.
import { githubAdapter, serveDispatchServer } from "@render-lab/triggers";

serveDispatchServer({
  webhooks: { github: githubAdapter() },
});

console.log(`issue-triage trigger server listening on :${process.env.PORT ?? 3000}`);
