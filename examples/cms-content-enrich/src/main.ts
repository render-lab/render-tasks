// Entry point for the cms-content-enrich Workflow service.
//
// Importing ./enrich registers cms.enrichDocument AND, transitively, every task
// it composes — sanity.getDocument/patchDocument and llm.summarize — because each
// package calls task(...) at module load. All register into the one shared
// @renderinc/sdk TaskRegistry (the peerDependency guarantees a single copy), so
// subtask dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./enrich.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
