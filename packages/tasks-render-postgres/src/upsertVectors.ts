import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { quoteIdent, vectorLiteral } from "./identifiers.js";
import { PG_RETRY } from "./retry.js";
import type { UpsertVectorsInput, UpsertVectorsResult } from "./types.js";

/**
 * Raw implementation of postgres.upsertVectors — one transaction, one upsert
 * per row. Embeddings are validated up front so a malformed row fails before
 * the transaction opens. Dimension consistency is NOT pre-checked; pgvector
 * rejects wrong-dimension vectors and that error propagates loudly.
 */
export async function upsertVectorsImpl(
  ctx: TaskContext,
  input: UpsertVectorsInput,
  deps: PostgresDeps = defaultDeps,
): Promise<UpsertVectorsResult> {
  const table = quoteIdent(input.table);
  if (input.rows.length === 0) return { table: input.table, upserted: 0 };

  // Validate every row before any statement is built (fail before the transaction).
  const literals = input.rows.map((r) => vectorLiteral(r.embedding));

  const sql =
    `INSERT INTO ${table} (id, content, metadata, embedding, updated_at) ` +
    "VALUES ($1, $2, $3::jsonb, $4::vector, now()) " +
    "ON CONFLICT (id) DO UPDATE SET " +
    "content = EXCLUDED.content, metadata = EXCLUDED.metadata, " +
    "embedding = EXCLUDED.embedding, updated_at = now()";

  const statements = input.rows.map((r, i) => ({
    sql,
    params: [r.id, r.content ?? null, r.metadata ?? null, literals[i]!],
  }));

  const { rowCounts } = await deps.db.batch(statements);
  return { table: input.table, upserted: rowCounts.reduce((a, b) => a + b, 0) };
}

/** Transactional vector upsert into the canonical schema. */
export const upsertVectors = task(
  { name: "postgres.upsertVectors", retry: PG_RETRY },
  upsertVectorsImpl,
);
