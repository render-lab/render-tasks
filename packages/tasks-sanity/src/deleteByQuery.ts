import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { DeleteByQueryInput, DeleteResult } from "./types.js";

/**
 * Raw implementation of sanity.deleteByQuery. Deletes every document matching a
 * GROQ query and returns the removed ids. Idempotent — a replay deletes what
 * remains and returns the empty set — so it is safe under SANITY_RETRY.
 */
export async function deleteByQueryImpl(
  ctx: TaskContext,
  input: DeleteByQueryInput,
  deps: SanityDeps = defaultDeps,
): Promise<DeleteResult> {
  if (input.query.trim() === "") {
    throw new Error("sanity.deleteByQuery requires a nonempty GROQ query.");
  }
  const deletedIds = await deps.sanity.deleteByQuery(input.query, input.params ?? {});
  return { deletedIds };
}

/** Delete all documents matching a GROQ query. */
export const deleteByQuery = task(
  { name: "sanity.deleteByQuery", retry: SANITY_RETRY },
  deleteByQueryImpl,
);
