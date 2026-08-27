// Entry point for the batch-pipeline Workflow service.
//
// Importing ./pipeline registers batch.run AND, transitively, every task it
// composes — postgres.migrate/upsert/query (+ the rest of postgres.*),
// kv.lock/unlock/incr (+ the rest of kv.*), llm.summarize (+ llm.*), and
// scrape.fetch — because each package calls task(...) at module load. All
// register into the one shared @renderinc/sdk TaskRegistry.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
