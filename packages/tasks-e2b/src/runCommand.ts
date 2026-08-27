import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { boundedText } from "@render-lab/tasks-core";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_NO_RETRY } from "./retry.js";
import type { RunCommandInput, RunCommandResult } from "./types.js";

/** Default per-stream cap for command stdout/stderr. */
const DEFAULT_MAX_OUTPUT_BYTES = 65_536;
/** Default command wall-clock timeout. */
const DEFAULT_TIMEOUT_MS = 60_000;

/**
 * Raw implementation of e2b.runCommand. Runs the shell command exactly once
 * (E2B_NO_RETRY — a hidden retry would re-run a side-effecting command) and
 * bounds stdout and stderr independently so a chatty command can never blow the
 * task result budget. A non-zero exit is a normal result, not a task failure.
 */
export async function runCommandImpl(
  ctx: TaskContext,
  input: RunCommandInput,
  deps: E2BDeps = defaultDeps,
): Promise<RunCommandResult> {
  const maxOutputBytes = input.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const result = await deps.e2b.runCommand({
    ...input,
    timeoutMs: input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  return {
    sandboxId: input.sandboxId,
    exitCode: result.exitCode,
    stdout: boundedText(result.stdout, maxOutputBytes),
    stderr: boundedText(result.stderr, maxOutputBytes),
  };
}

/** Run a shell command in a sandbox, once, with bounded output. */
export const runCommand = task(
  { name: "e2b.runCommand", retry: E2B_NO_RETRY },
  runCommandImpl,
);
