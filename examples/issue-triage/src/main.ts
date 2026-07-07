// Entry point for the issue-triage Workflow service.
//
// Tasks register as a side-effect of import: each `task(...)` call runs at
// module load and adds itself to the SDK's singleton TaskRegistry. In the
// Render runtime the task server auto-starts once RENDER_SDK_SOCKET_PATH is
// set, so this file just needs to import every module that defines a task.
import { task } from "@renderinc/sdk/workflows";

// Smoke task: zero-argument, no external deps. Proves the service builds,
// registers, and executes before any vendor integration is involved.
task({ name: "ping" }, function ping(): string {
  return "pong";
});
