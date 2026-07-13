// JSON-only DTOs for the Snowflake SQL API v2 tasks.
//
// Every value that crosses a task boundary is JSON-serializable (ADR-0003):
// no SDK objects, no `Date`, no `Buffer`, no streams, no `bigint`, no raw
// `Response`. Snowflake's SQL API already returns every cell as a string or
// null, so `rows` stays `(string | null)[][]` — the package never parses a
// numeric or timestamp cell back into a JS number (that would lose precision
// on values like `9007199254740993`).

export type SnowflakeTokenType = "OAUTH" | "KEYPAIR_JWT" | "PROGRAMMATIC_ACCESS_TOKEN";
export type SnowflakeBindingType =
  | "TEXT"
  | "FIXED"
  | "REAL"
  | "BOOLEAN"
  | "DATE"
  | "TIME"
  | "TIMESTAMP_LTZ"
  | "TIMESTAMP_NTZ"
  | "TIMESTAMP_TZ";
export interface SnowflakeBinding {
  type: SnowflakeBindingType;
  value: string | null;
}
export interface StatementContext {
  database?: string;
  schema?: string;
  warehouse?: string;
  role?: string;
}
export interface StatementInput extends StatementContext {
  statement: string;
  requestId: string;
  bindings?: SnowflakeBinding[];
  timeoutSeconds?: number;
}
export interface QueryInput extends StatementInput {
  maxRows?: number;
}
export interface ExecuteInput extends StatementInput {}
export interface SnowflakeColumn {
  name: string;
  type: string;
  nullable: boolean;
  precision: number | null;
  scale: number | null;
}
export interface SnowflakePartition {
  index: number;
  rowCount: number;
  uncompressedSize: number;
}
export interface StatementRef {
  statementHandle: string;
  requestId: string;
}
export interface StatementResult extends StatementRef {
  status: "succeeded";
  columns: SnowflakeColumn[];
  rows: (string | null)[][];
  partitions: SnowflakePartition[];
  partition: number;
}
export interface ExecuteResult extends StatementRef {
  status: "succeeded" | "running";
  affectedRows: number | null;
}
export interface InsertRowsInput extends StatementContext {
  table: string;
  columns: string[];
  rows: (string | number | boolean | null)[][];
  requestId: string;
}
export interface InsertRowsResult extends StatementRef {
  insertedRows: number | null;
}
export interface ExecuteManyInput extends StatementContext {
  statements: string[];
  requestId: string;
  timeoutSeconds?: number;
}
export interface ExecuteManyResult extends StatementRef {
  statementHandles: string[];
}
export interface SubmitStatementInput extends StatementInput {}
export type StatementStatus = "running" | "succeeded" | "failed" | "canceled";
export interface GetStatementStatusInput {
  statementHandle: string;
  requestId: string;
}
export interface StatementStatusResult extends StatementRef {
  status: StatementStatus;
  code: string | null;
  message: string | null;
}
export interface AwaitStatementInput extends GetStatementStatusInput {}
export interface GetStatementResultsInput extends GetStatementStatusInput {
  partition?: number;
  maxBytes?: number;
}
export interface CancelStatementInput extends GetStatementStatusInput {}
export interface CancelStatementResult extends StatementRef {
  canceled: true;
}
