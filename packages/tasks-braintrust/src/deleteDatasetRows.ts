import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type {
  DeleteDatasetRowsInput,
  DeleteDatasetRowsResult,
} from "./types.js";

/**
 * Raw implementation of braintrust.deleteDatasetRows. Idempotent: Braintrust
 * soft-deletes via an `_object_delete` insert, so a repeated delete or an
 * already-absent row converges to success — safe under BRAINTRUST_RETRY. An
 * empty id list is a no-op that returns no ids without calling the port.
 * Bounded to at most 1000 ids per call.
 */
export async function deleteDatasetRowsImpl(
  ctx: TaskContext,
  input: DeleteDatasetRowsInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<DeleteDatasetRowsResult> {
  if (input.rowIds.length === 0) {
    return { deletedRowIds: [] };
  }
  if (input.rowIds.length > 1000) {
    throw new Error(
      "braintrust.deleteDatasetRows accepts at most 1000 ids per call.",
    );
  }
  for (const id of input.rowIds) {
    if (typeof id !== "string" || id.trim().length === 0) {
      throw new Error(
        "braintrust.deleteDatasetRows requires non-blank row ids.",
      );
    }
  }
  await deps.braintrust.deleteDatasetRows(input);
  return { deletedRowIds: input.rowIds };
}

/** Soft-delete dataset rows by stable id. */
export const deleteDatasetRows = task(
  { name: "braintrust.deleteDatasetRows", retry: BRAINTRUST_RETRY },
  deleteDatasetRowsImpl,
);
