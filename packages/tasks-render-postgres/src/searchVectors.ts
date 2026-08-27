import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { quoteIdent, vectorLiteral } from "./identifiers.js";
import { PG_RETRY } from "./retry.js";
import type { SearchVectorsInput, SearchVectorsResult, VectorSearchRow } from "./types.js";

/**
 * Raw implementation of postgres.searchVectors — cosine nearest-neighbor search
 * over the canonical schema. The embedding column itself is intentionally not
 * returned (large, rarely wanted); use postgres.query when you need it.
 *
 * `filter` is serialized once and validated: an empty or all-undefined filter
 * (`{}`, `{ k: undefined }`) would serialize to `'{}'`, and `metadata @> '{}'`
 * matches every row — that's refused rather than silently returning unfiltered
 * results labeled as filtered. Omit `filter` entirely to search unfiltered.
 */
export async function searchVectorsImpl(
  ctx: TaskContext,
  input: SearchVectorsInput,
  deps: PostgresDeps = defaultDeps,
): Promise<SearchVectorsResult> {
  const table = quoteIdent(input.table);
  const literal = vectorLiteral(input.embedding);
  const limit = Math.min(Math.max(Math.floor(input.limit ?? 10), 1), 1000);

  let serializedFilter: string | null = null;
  if (input.filter !== undefined) {
    const serialized = JSON.stringify(input.filter);
    if (serialized === undefined || serialized === "{}" || serialized === "null") {
      throw new Error(
        "searchVectors: `filter` must contain at least one defined value " +
          "(an empty filter would match every row — omit `filter` to search unfiltered)",
      );
    }
    serializedFilter = serialized;
  }

  const sql =
    "SELECT id, content, metadata, 1 - (embedding <=> $1::vector) AS similarity " +
    `FROM ${table} ` +
    "WHERE ($2::jsonb IS NULL OR metadata @> $2::jsonb) " +
    "AND ($3::float8 IS NULL OR (embedding <=> $1::vector) <= $3) " +
    "ORDER BY embedding <=> $1::vector " +
    "LIMIT $4";

  const { rows } = await deps.db.query(sql, [
    literal,
    serializedFilter,
    input.maxDistance ?? null,
    limit,
  ]);
  return { rows: rows as unknown as VectorSearchRow[] };
}

/** Cosine similarity search (metadata containment filter + max-distance cutoff). */
export const searchVectors = task(
  { name: "postgres.searchVectors", retry: PG_RETRY },
  searchVectorsImpl,
);
