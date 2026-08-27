import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_LIFECYCLE_RETRY } from "./retry.js";
import type { SandboxIdInput, SandboxLifecycleResult } from "./types.js";

/**
 * Raw implementation of e2b.killSandbox. Convergent: the port returns whether a
 * live sandbox was killed, so a not-found or already-killed sandbox normalizes
 * to `{ status: "killed", changed: false }`. A retry after a lost response is
 * therefore safe.
 */
export async function killSandboxImpl(
  ctx: TaskContext,
  input: SandboxIdInput,
  deps: E2BDeps = defaultDeps,
): Promise<SandboxLifecycleResult> {
  const changed = await deps.e2b.killSandbox(input.sandboxId);
  return { sandboxId: input.sandboxId, status: "killed", changed };
}

/** Terminate a sandbox; not-found normalizes to success. */
export const killSandbox = task(
  { name: "e2b.killSandbox", retry: E2B_LIFECYCLE_RETRY },
  killSandboxImpl,
);
