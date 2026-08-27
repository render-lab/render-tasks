// Entry point for the incident-response Workflow service.
//
// Importing ./pipeline registers incident.run AND, transitively, every task it
// composes — sentry.listNewErrors (+ the rest of sentry.*), llm.classify (+ the
// rest of llm.*), jira.createIssue (+ jira.*), pagerduty.trigger (+ pagerduty.*),
// discord.postMessage (+ discord.*), slack.postMessage (+ slack.*) — because each
// package calls task(...) at module load. All register into the one shared
// @renderinc/sdk TaskRegistry (the peerDependency guarantees a single copy), so
// subtask dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
