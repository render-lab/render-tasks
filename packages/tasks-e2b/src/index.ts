// @render-lab/tasks-e2b — durable E2B sandbox tasks.
//
// Importing this module registers the e2b.* tasks (createSandbox, getSandbox,
// pauseSandbox, resumeSandbox, killSandbox, runCommand, runCode, writeFiles,
// readFile, listFiles, getSandboxLogs, getSandboxMetrics) with the Workflows
// TaskRegistry as a side effect. The package root is the only entry point:
// there is no webhook subpath (E2B lifecycle uses polling and explicit cleanup,
// ADR-0017). Every task returns JSON-only DTOs and reconnects to the sandbox
// for each operation; only sandbox ids cross a task boundary.

export * from "./types.js";
export {
  e2bPort,
  defaultDeps,
  IDEMPOTENCY_METADATA_KEY,
  type E2BPort,
  type E2BDeps,
  type E2BPortOptions,
  type E2BSandboxSdk,
  type FetchLike,
} from "./client.js";
export { E2B_READ_RETRY, E2B_LIFECYCLE_RETRY, E2B_NO_RETRY } from "./retry.js";

export { createSandbox, createSandboxImpl } from "./createSandbox.js";
export { getSandbox, getSandboxImpl } from "./getSandbox.js";
export { pauseSandbox, pauseSandboxImpl } from "./pauseSandbox.js";
export { resumeSandbox, resumeSandboxImpl } from "./resumeSandbox.js";
export { killSandbox, killSandboxImpl } from "./killSandbox.js";
export { runCommand, runCommandImpl } from "./runCommand.js";
export { runCode, runCodeImpl } from "./runCode.js";
export { writeFiles, writeFilesImpl } from "./writeFiles.js";
export { readFile, readFileImpl } from "./readFile.js";
export { listFiles, listFilesImpl } from "./listFiles.js";
export { getSandboxLogs, getSandboxLogsImpl } from "./getSandboxLogs.js";
export { getSandboxMetrics, getSandboxMetricsImpl } from "./getSandboxMetrics.js";
