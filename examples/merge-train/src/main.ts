// Entry point for the merge-train Workflow service.
//
// Importing ./pipeline registers mergeTrain.run AND, transitively, every task it
// composes — gitlab.listMergeRequests/getMergeRequest/mergeWhenGreen/comment
// (+ the rest of gitlab.*), kv.lock/unlock (+ the rest of kv.*), and
// slack.postMessage — because each package calls task(...) at module load. All
// register into the one shared @renderinc/sdk TaskRegistry (the peerDependency
// guarantees a single copy), so subtask dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
