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
