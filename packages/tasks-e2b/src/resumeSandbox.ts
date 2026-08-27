import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_LIFECYCLE_RETRY } from "./retry.js";
import type { SandboxIdInput, SandboxLifecycleResult } from "./types.js";

/**
 * Raw implementation of e2b.resumeSandbox. Reconnecting resumes a paused sandbox
 * as a side effect; a re-run of a running sandbox is harmless, so this reports
 * `{ status: "running", changed: true }` and is safe under lifecycle retry.
 */
export async function resumeSandboxImpl(
  ctx: TaskContext,
  input: SandboxIdInput,
  deps: E2BDeps = defaultDeps,
): Promise<SandboxLifecycleResult> {
  await deps.e2b.resumeSandbox(input.sandboxId);
  return { sandboxId: input.sandboxId, status: "running", changed: true };
}

/** Bring a paused sandbox back to running. */
export const resumeSandbox = task(
  { name: "e2b.resumeSandbox", retry: E2B_LIFECYCLE_RETRY },
  resumeSandboxImpl,
);
