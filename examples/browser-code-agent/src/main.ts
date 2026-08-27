// Entry point for the browser-code-agent Workflow service.
//
// Importing ./pipeline registers browserCodeAgent.run AND, transitively, every
// task it composes — browserbase.createSession/runActions/captureScreenshot/
// closeSession and e2b.createSandbox/writeFiles/runCode/readFile/killSandbox —
// because each package calls task(...) at module load. They register into the
// one shared @renderinc/sdk TaskRegistry (the peerDependency guarantees a single
// copy), so subtask dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
