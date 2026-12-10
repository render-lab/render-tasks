// Entry point for the approval-gate Workflow service.
//
// Importing ./approval registers approval.runApproval AND, transitively, every
// task it composes — slack.openThread, slack.awaitReaction, slack.postMessage —
// because @render-lab/tasks-slack calls task(...) at module load. All register
// into the one shared @renderinc/sdk TaskRegistry (the peerDependency guarantees
// a single copy), so subtask dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./approval.js";
import "./approvalFlow.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
