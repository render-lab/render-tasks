/** A JSON-serializable database row (column name → value). */
export type JsonRow = Record<string, unknown>;

/** A single SQL statement with optional positional (`$1`, `$2`, …) params. */
export interface Statement {
  sql: string;
  params?: unknown[];
}

export interface QueryInput {
  sql: string;
  params?: unknown[];
}
export interface QueryResult {
  rows: JsonRow[];
  rowCount: number;
}

export interface ExecuteInput {
  sql: string;
  params?: unknown[];
}
export interface ExecuteResult {
  rowCount: number;
}

export interface UpsertInput {
  /** Target table. NOTE: interpolated into SQL — must be a trusted identifier, not user input. */
  table: string;
  /** Rows to insert-or-update. All rows must share the same columns (keys of the first row). */
  rows: JsonRow[];
  /** Columns that form the conflict target (e.g. the primary key / unique index). */
  conflictColumns: string[];
  /** Columns to overwrite on conflict; defaults to every non-conflict column. */
  updateColumns?: string[];
}
export interface UpsertResult {
  rowCount: number;
}

export interface TransactionInput {
  /** Statements run in order inside a single transaction; any error rolls the batch back. */
  statements: Statement[];
}
export interface TransactionResult {
  rowCounts: number[];
}

/** A named, idempotent schema migration. `name` is recorded so it runs at most once. */
export interface Migration {
  name: string;
  sql: string;
}
export interface MigrateInput {
  migrations: Migration[];
}
export interface MigrateResult {
  /** Names of the migrations applied on this run (empty when everything was already applied). */
  applied: string[];
}

export interface SetupVectorStoreInput {
  /** Table to create (only configurable identifier; canonical columns otherwise). */
  table: string;
  /** Embedding dimensions, e.g. 1536. Integer 1..16000. */
  dimensions: number;
  /** ANN index: "hnsw" (default) | "ivfflat" | "none". Cosine ops only in v1. */
  index?: "hnsw" | "ivfflat" | "none";
}

export interface SetupVectorStoreResult {
  table: string;
  /** True on success — extension created or already present. */
  extensionReady: boolean;
  /** False when the table already existed. */
  tableCreated: boolean;
  /** False when it already existed or index: "none". */
  indexCreated: boolean;
}

export interface VectorRowInput {
  id: string;
  content?: string | null;
  metadata?: Record<string, unknown> | null;
  embedding: number[];
}

export interface UpsertVectorsInput {
  table: string;
  rows: VectorRowInput[];
}

export interface UpsertVectorsResult {
  table: string;
  upserted: number;
}

export interface SearchVectorsInput {
  table: string;
  embedding: number[];
  /** Max rows, default 10, cap 1000. */
  limit?: number;
  /** Only rows with cosine distance <= maxDistance (similarity >= 1 - maxDistance). */
  maxDistance?: number;
  /** jsonb containment filter: metadata @> filter. */
  filter?: Record<string, unknown>;
}

export interface VectorSearchRow {
  id: string;
  content: string | null;
  metadata: Record<string, unknown> | null;
  /** Cosine similarity, 1 - distance, higher is better. */
  similarity: number;
}

export interface SearchVectorsResult {
  rows: VectorSearchRow[];
}

export interface DeleteVectorsInput {
  table: string;
  /** Provide exactly one of ids | filter. */
  ids?: string[];
  /** jsonb containment filter: metadata @> filter. Must be non-empty. */
  filter?: Record<string, unknown>;
}

export interface DeleteVectorsResult {
  table: string;
  deleted: number;
}
