// Web service entry point: the on-demand HTTP trigger for this workflow.
// Deploy as a Render web service (start: node dist/trigger-server.js).
//
// edge.deploy is fired ON RELEASE — your CI/deploy step calls it, so this is an
// on-demand dispatch (not a schedule). `serveDispatchServer` with no webhook
// adapters serves the generic bearer-authed endpoint:
//
//   POST /tasks/edge.deploy
//   Authorization: Bearer $DISPATCH_TOKEN
//   { "release": "v1.4.2", "purgeUrls": ["https://example.com/app.js"] }
//
// Config from env: WORKFLOW_SLUG + RENDER_API_KEY (dispatch), DISPATCH_TOKEN
// (bearer), PORT (set by Render). Only dispatch credentials live here — the
// Cloudflare/Slack keys belong to the Workflow service, not this one.
import { serveDispatchServer } from "@render-lab/triggers";

serveDispatchServer();

console.log(`edge-ops trigger server listening on :${process.env.PORT ?? 3000}`);
