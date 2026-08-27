import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type {
  ListDatasetRowsInput,
  ListDatasetRowsResult,
} from "./types.js";

/**
 * Raw implementation of braintrust.listDatasetRows. Read-only, replay-safe. The
 * page limit is bounded to 1..1000; the port additionally rejects a serialized
 * page at or above the 4 MB boundary limit with guidance to lower the limit.
 */
export async function listDatasetRowsImpl(
  ctx: TaskContext,
  input: ListDatasetRowsInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<ListDatasetRowsResult> {
  if (input.limit !== undefined && (input.limit < 1 || input.limit > 1000)) {
    throw new Error(
      "braintrust.listDatasetRows limit must be between 1 and 1000.",
    );
  }
  return deps.braintrust.listDatasetRows(input);
}

/** Read one bounded page of dataset rows. */
export const listDatasetRows = task(
  { name: "braintrust.listDatasetRows", retry: BRAINTRUST_RETRY },
  listDatasetRowsImpl,
);
