// Entry point for the order-ops Workflow service.
//
// Importing ./pipeline registers orderOps.run AND, transitively, every task it
// composes — shopify.getOrder/fulfillOrder/updateInventory, resend.send,
// slack.postMessage — because each package calls task(...) at module load. All
// of them register into the one shared @renderinc/sdk TaskRegistry (the
// peerDependency guarantees a single copy), so subtask dispatch by name works
// across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
