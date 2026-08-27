import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_REQUEST_RETRY } from "./retry.js";
import { affectedRowsFrom, buildInsertRows } from "./sql.js";
import type { InsertRowsInput, InsertRowsResult } from "./types.js";

/**
 * Raw implementation of snowflake.insertRows. Builds a parameterized multi-row
 * INSERT (identifiers quoted, every value a positional bind) and submits it
 * synchronously. Bind-based inserts keep wide numeric and timestamp values
 * exact. The submission carries the caller UUID and retry=true, so a retried
 * attempt is deduped by Snowflake rather than double-inserting.
 */
export async function insertRowsImpl(
  ctx: TaskContext,
  input: InsertRowsInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<InsertRowsResult> {
  const { statement, bindings } = buildInsertRows(input);
  const result = await deps.snowflake.submit(
    {
      statement,
      bindings,
      requestId: input.requestId,
      database: input.database,
      schema: input.schema,
      warehouse: input.warehouse,
      role: input.role,
    },
    { async: false },
  );
  const insertedRows = "rows" in result ? affectedRowsFrom(result.rows) : null;
  return {
    statementHandle: result.statementHandle,
    requestId: input.requestId,
    insertedRows,
  };
}

/** Insert rows via a parameterized, bind-safe INSERT. */
export const insertRows = task(
  { name: "snowflake.insertRows", retry: SNOWFLAKE_REQUEST_RETRY },
  insertRowsImpl,
);
