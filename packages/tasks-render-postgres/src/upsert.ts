import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { PG_RETRY } from "./retry.js";
import type { UpsertInput, UpsertResult } from "./types.js";

/**
 * Raw implementation of postgres.upsert — a bulk insert-or-update by conflict key.
 *
 * Builds one parameterized `INSERT … ON CONFLICT (…) DO UPDATE` from the rows.
 * Values are parameterized; the table and column *names* are interpolated, so
 * they must be trusted identifiers (not user input). Idempotent, so it is safe
 * under the durable retry.
 */
export async function upsertImpl(
  ctx: TaskContext,
  input: UpsertInput,
  deps: PostgresDeps = defaultDeps,
): Promise<UpsertResult> {
  if (input.rows.length === 0) return { rowCount: 0 };

  const columns = Object.keys(input.rows[0]!);
  if (columns.length === 0) return { rowCount: 0 };

  const values: unknown[] = [];
  const tuples = input.rows.map((row) => {
    const placeholders = columns.map((c) => {
      values.push(row[c]);
      return `$${values.length}`;
    });
    return `(${placeholders.join(", ")})`;
  });

  const updateColumns =
    input.updateColumns ?? columns.filter((c) => !input.conflictColumns.includes(c));

  const conflict = `(${input.conflictColumns.join(", ")})`;
  const action =
    updateColumns.length === 0
      ? "DO NOTHING"
      : `DO UPDATE SET ${updateColumns.map((c) => `${c} = EXCLUDED.${c}`).join(", ")}`;

  const sql =
    `INSERT INTO ${input.table} (${columns.join(", ")}) VALUES ${tuples.join(", ")} ` +
    `ON CONFLICT ${conflict} ${action}`;

  const { rowCount } = await deps.db.query(sql, values);
  return { rowCount };
}

/** Bulk insert-or-update by conflict key. */
export const upsert = task({ name: "postgres.upsert", retry: PG_RETRY }, upsertImpl);
