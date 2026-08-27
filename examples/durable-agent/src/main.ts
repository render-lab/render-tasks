// Entry point for the durable-agent Workflow service.
//
// Importing ./agent registers durableAgent.run AND, transitively, every task it
// composes — agent.plan/step/reflect/loop, llm.complete, notion.upsertPage/
// appendBlock, http.request — plus the fetchUrl/recordFinding ToolBindings via
// ./tools. Each package calls task(...) / registerAgentTool at module load, all
// into the one shared @renderinc/sdk TaskRegistry (the peerDependency guarantees a
// single copy), so subtask dispatch by name works across packages.
//
// The moat on a slide: agent.loop drives step -> tool -> step where each step
// decision and each tool call is a durable subtask, so a crash mid-loop replays
// completed subtasks from checkpoint on restart instead of starting over.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./agent.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
