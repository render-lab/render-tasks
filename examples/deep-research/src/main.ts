// Entry point for the deep-research Workflow service.
//
// Importing ./research registers research.runResearch AND, transitively, every
// task it composes — scrape.fetch/extract, llm.summarize/complete,
// notion.upsertPage — because each package calls task(...) at module load. They
// register into the one shared @renderinc/sdk TaskRegistry (the peerDependency
// guarantees a single copy), so subtask dispatch by name works across packages.
//
// This demo reuses @render-lab/tasks-llm with zero changes from the issue-triage
// demo: two workflows, one LLM package. That's the composability claim on a slide.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./research.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
