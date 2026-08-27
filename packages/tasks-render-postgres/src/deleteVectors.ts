import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { quoteIdent } from "./identifiers.js";
import { PG_RETRY } from "./retry.js";
import type { DeleteVectorsInput, DeleteVectorsResult } from "./types.js";

/**
 * Raw implementation of postgres.deleteVectors — delete by ids OR by metadata
 * containment filter, never both, never neither. An empty filter would match —
 * and delete — every row, so it is refused; "delete all" is deliberately not an
 * affordance here (use postgres.execute with explicit SQL).
 */
export async function deleteVectorsImpl(
  ctx: TaskContext,
  input: DeleteVectorsInput,
  deps: PostgresDeps = defaultDeps,
): Promise<DeleteVectorsResult> {
  const table = quoteIdent(input.table);
  const hasIds = input.ids !== undefined;
  const hasFilter = input.filter !== undefined;
  if (hasIds === hasFilter) {
    throw new Error("deleteVectors requires exactly one of `ids` or `filter`");
  }
  if (hasIds && input.ids!.length === 0) {
    throw new Error("deleteVectors: `ids` must be non-empty");
  }
  if (hasIds) {
    const { rowCount } = await deps.db.query(`DELETE FROM ${table} WHERE id = ANY($1)`, [
      input.ids,
    ]);
    return { table: input.table, deleted: rowCount };
  }

  // hasFilter is true (validated above: exactly one of ids/filter is provided)
  const serialized = JSON.stringify(input.filter!);
  if (serialized === undefined || serialized === "{}" || serialized === "null") {
    throw new Error(
      "deleteVectors: `filter` must contain at least one defined value " +
        "(an empty filter would delete every row)",
    );
  }
  const { rowCount } = await deps.db.query(
    `DELETE FROM ${table} WHERE metadata @> $1::jsonb`,
    [serialized],
  );
  return { table: input.table, deleted: rowCount };
}

/** Delete vectors by ids or metadata filter (exactly one selector required). */
export const deleteVectors = task(
  { name: "postgres.deleteVectors", retry: PG_RETRY },
  deleteVectorsImpl,
);
