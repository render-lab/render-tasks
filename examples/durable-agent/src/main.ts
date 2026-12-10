// Importing the example registers its tasks and the task packs it calls.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./agent.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
