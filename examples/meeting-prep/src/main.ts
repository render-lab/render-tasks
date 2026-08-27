// Entry point for the meeting-prep Workflow service.
//
// Importing ./pipeline registers meetingPrep.run AND, transitively, every task it
// composes — gmail.search (+ the rest of gmail.*), llm.summarize (+ llm.*),
// gdrive.upload (+ gdrive.*), gcal.createEvent/suggestTime (+ gcal.*) — because
// each package calls task(...) at module load. All register into the one shared
// @renderinc/sdk TaskRegistry (the peerDependency guarantees a single copy), so
// subtask dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
