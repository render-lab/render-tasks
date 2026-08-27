import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_LIFECYCLE_RETRY } from "./retry.js";
import type { PauseSandboxInput, SandboxLifecycleResult } from "./types.js";

/**
 * Raw implementation of e2b.pauseSandbox. Convergent: the port returns whether
 * the call actually paused a running sandbox, so an already-paused sandbox
 * normalizes to `{ status: "paused", changed: false }`. `keepMemory` defaults to
 * true so a resumed sandbox keeps its process state.
 */
export async function pauseSandboxImpl(
  ctx: TaskContext,
  input: PauseSandboxInput,
  deps: E2BDeps = defaultDeps,
): Promise<SandboxLifecycleResult> {
  const changed = await deps.e2b.pauseSandbox(
    input.sandboxId,
    input.keepMemory ?? true,
  );
  return { sandboxId: input.sandboxId, status: "paused", changed };
}

/** Snapshot a running sandbox; already-paused is a no-op. */
export const pauseSandbox = task(
  { name: "e2b.pauseSandbox", retry: E2B_LIFECYCLE_RETRY },
  pauseSandboxImpl,
);
