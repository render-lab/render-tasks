import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_LIFECYCLE_RETRY } from "./retry.js";
import type { CreateSandboxInput, CreateSandboxResult } from "./types.js";

/**
 * Raw implementation of e2b.createSandbox. Find-or-create by the reserved
 * `_render_tasks_idempotency_key` metadata key: look for an existing sandbox
 * first and return it (running or paused) with `created: false`, so a lifecycle
 * retry after a lost response never spawns a second sandbox. Only when none
 * exists do we create one and return it with `created: true`.
 */
export async function createSandboxImpl(
  ctx: TaskContext,
  input: CreateSandboxInput,
  deps: E2BDeps = defaultDeps,
): Promise<CreateSandboxResult> {
  if (!input.idempotencyKey || input.idempotencyKey.trim() === "") {
    throw new Error(
      "e2b.createSandbox requires a non-empty idempotencyKey so a retried create can re-find its sandbox.",
    );
  }
  const existing = await deps.e2b.findSandbox(input.idempotencyKey);
  if (existing) {
    return { ...existing, created: false };
  }
  const created = await deps.e2b.createSandbox(input);
  return { ...created, created: true };
}

/** Idempotent find-or-create of a sandbox by idempotency key. */
export const createSandbox = task(
  { name: "e2b.createSandbox", retry: E2B_LIFECYCLE_RETRY },
  createSandboxImpl,
);
