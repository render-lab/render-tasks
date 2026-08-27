import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_CONVERGENT_RETRY } from "./retry.js";
import type { DeleteContextInput, DeleteContextResult } from "./types.js";

/**
 * Raw implementation of browserbase.deleteContext. Convergent: the port
 * normalizes a 404 (already gone) to `deleted: false`, so a retried delete
 * settles on the same terminal state instead of throwing.
 */
export async function deleteContextImpl(
  ctx: TaskContext,
  input: DeleteContextInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<DeleteContextResult> {
  const deleted = await deps.browserbase.deleteContext(input.contextId);
  return { contextId: input.contextId, deleted };
}

/** Delete a context; convergent on repeat. */
export const deleteContext = task(
  { name: "browserbase.deleteContext", retry: BROWSERBASE_CONVERGENT_RETRY },
  deleteContextImpl,
);
