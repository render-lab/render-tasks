import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostgresDeps } from "./client.js";
import { quoteIdent } from "./identifiers.js";
import { PG_RETRY } from "./retry.js";
import type { SetupVectorStoreInput, SetupVectorStoreResult } from "./types.js";

const INDEX_SUFFIX = "_embedding_idx";

/**
 * Raw implementation of postgres.setupVectorStore — idempotent pgvector DDL:
 * extension, canonical table (id/content/metadata/embedding/timestamps), and a
 * cosine ANN index. Three separate statements (not a transaction) so a re-run
 * after partial failure converges. CREATE EXTENSION needs role privileges; on a
 * locked-down instance Postgres's own permission error propagates untouched.
 */
export async function setupVectorStoreImpl(
  ctx: TaskContext,
  input: SetupVectorStoreInput,
  deps: PostgresDeps = defaultDeps,
): Promise<SetupVectorStoreResult> {
  const table = quoteIdent(input.table);
  const dims = input.dimensions;
  if (!Number.isInteger(dims) || dims < 1 || dims > 16000) {
    throw new Error(
      `dimensions must be an integer between 1 and 16000 (pgvector's limit), got ${dims}`,
    );
  }
  const index = input.index ?? "hnsw";
  if (index !== "hnsw" && index !== "ivfflat" && index !== "none") {
    throw new Error(
      `index must be "hnsw", "ivfflat", or "none", got "${String(index)}"`,
    );
  }
  // Derived from the validated table name; re-check only the 63-char cap
  // (truncate the table part, never the suffix).
  const indexName = quoteIdent(
    input.table.slice(0, 63 - INDEX_SUFFIX.length) + INDEX_SUFFIX,
  );

  const exists = async (quoted: string): Promise<boolean> => {
    const { rows } = await deps.db.query("SELECT to_regclass($1) AS r", [quoted]);
    return rows[0]?.r != null;
  };

  await deps.db.query("CREATE EXTENSION IF NOT EXISTS vector");

  const tableExisted = await exists(table);
  await deps.db.query(
    `CREATE TABLE IF NOT EXISTS ${table} (` +
      "id text PRIMARY KEY, content text, metadata jsonb, " +
      `embedding vector(${dims}) NOT NULL, ` +
      "created_at timestamptz NOT NULL DEFAULT now(), " +
      "updated_at timestamptz NOT NULL DEFAULT now())",
  );

  let indexCreated = false;
  if (index !== "none") {
    const indexExisted = await exists(indexName);
    await deps.db.query(
      `CREATE INDEX IF NOT EXISTS ${indexName} ON ${table} ` +
        `USING ${index} (embedding vector_cosine_ops)`,
    );
    indexCreated = !indexExisted;
  }

  return {
    table: input.table,
    extensionReady: true,
    tableCreated: !tableExisted,
    indexCreated,
  };
}

/** Idempotent pgvector setup: extension + canonical table + cosine ANN index. */
export const setupVectorStore = task(
  { name: "postgres.setupVectorStore", retry: PG_RETRY },
  setupVectorStoreImpl,
);
