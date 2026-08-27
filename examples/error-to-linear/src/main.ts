// Entry point for the error-to-linear Workflow service.
//
// Importing ./triage registers errorToLinear.run AND, transitively, every task
// it composes — llm.classify (+ the rest of llm.*), linear.createIssue (+ the
// rest of linear.*), slack.postMessage (+ the rest of slack.*) — because each
// package calls task(...) at module load. All register into the one shared
// @renderinc/sdk TaskRegistry (the peerDependency guarantees a single copy), so
// subtask dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./triage.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
