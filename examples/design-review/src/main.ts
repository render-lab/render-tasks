// Entry point for the design-review Workflow service.
//
// Importing ./pipeline registers design.review AND, transitively, every task it
// composes — figma.getFile (+ the rest of figma.*), llm.complete (+ the rest of
// llm.*), and slack.postMessage (+ slack.*) — because each package calls task(...)
// at module load. All register into the one shared @renderinc/sdk TaskRegistry
// (the peerDependency guarantees a single copy), so subtask dispatch by name works
// across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
