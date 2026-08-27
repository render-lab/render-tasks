// Entry point for the support-to-crm Workflow service.
//
// Importing ./pipeline registers support.run AND, transitively, every task it
// composes — intercom.getConversation (+ the rest of intercom.*), llm.summarize
// (+ the rest of llm.*), hubspot.upsertContact/logActivity (+ hubspot.createDeal),
// slack.postMessage (+ the rest of slack.*) — because each package calls task(...)
// at module load. All register into the one shared @renderinc/sdk TaskRegistry
// (the peerDependency guarantees a single copy), so subtask dispatch by name works
// across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
