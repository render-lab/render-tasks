import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type {
  UpsertDatasetRowsInput,
  UpsertDatasetRowsResult,
} from "./types.js";

/**
 * Raw implementation of braintrust.upsertDatasetRows. Every row carries a stable
 * caller id, so the insert overwrites the same records on replay — safe under
 * BRAINTRUST_RETRY. Rejects a missing/blank id or a duplicate id up front so a
 * caller can never lose or collide rows. Bounded to 1..1000 rows per call.
 */
export async function upsertDatasetRowsImpl(
  ctx: TaskContext,
  input: UpsertDatasetRowsInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<UpsertDatasetRowsResult> {
  if (input.rows.length < 1 || input.rows.length > 1000) {
    throw new Error(
      "braintrust.upsertDatasetRows accepts 1 to 1000 rows per call.",
    );
  }
  const seen = new Set<string>();
  for (const row of input.rows) {
    if (typeof row.id !== "string" || row.id.trim().length === 0) {
      throw new Error(
        "braintrust.upsertDatasetRows requires a stable non-blank id on every row.",
      );
    }
    if (seen.has(row.id)) {
      throw new Error(
        `braintrust.upsertDatasetRows received a duplicate row id "${row.id}".`,
      );
    }
    seen.add(row.id);
  }
  const rowIds = await deps.braintrust.upsertDatasetRows(input);
  return { rowIds };
}

/** Insert or overwrite dataset rows by stable id. */
export const upsertDatasetRows = task(
  { name: "braintrust.upsertDatasetRows", retry: BRAINTRUST_RETRY },
  upsertDatasetRowsImpl,
);
