// Entry point for the support-data-ops Workflow service.
//
// Importing ./pipeline registers supportDataOps.run AND, transitively, every
// task it composes — zendesk.incrementalExportTickets (+ the rest of zendesk.*),
// llm.classify (+ the rest of llm.*), salesforce.upsertRecord (+ the rest of
// salesforce.*), snowflake.insertRows (+ the rest of snowflake.*), and
// twilio.sendMessage (+ the rest of twilio.*) — because each package calls
// task(...) at module load. All register into the one shared @renderinc/sdk
// TaskRegistry (the peerDependency guarantees a single copy), so subtask
// dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "supportDataOps.ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
