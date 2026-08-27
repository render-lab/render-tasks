import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_REQUEST_RETRY } from "./retry.js";
import { affectedRowsFrom } from "./sql.js";
import type { ExecuteInput, ExecuteResult } from "./types.js";

/**
 * Raw implementation of snowflake.execute. Runs one DML/DDL statement
 * synchronously (async: false). A 200 result set carries the DML row counts,
 * which are summed into affectedRows without parsing any wide value cell. A 202
 * (still running past the timeout) is returned as a running handle with a null
 * count so the caller can await it. The submission is replay-safe: the same
 * caller UUID plus retry=true means Snowflake dedupes a resent submission.
 */
export async function executeImpl(
  ctx: TaskContext,
  input: ExecuteInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<ExecuteResult> {
  const result = await deps.snowflake.submit(input, { async: false });
  if ("rows" in result) {
    return {
      statementHandle: result.statementHandle,
      requestId: result.requestId,
      status: "succeeded",
      affectedRows: affectedRowsFrom(result.rows),
    };
  }
  if ("affectedRows" in result) {
    return result;
  }
  throw new Error(
    `Snowflake execute received a multi-statement result for a single statement ` +
      `(${result.statementHandle}). Use snowflake.executeMany for multiple statements.`,
  );
}

/** Run one DML/DDL statement and return affected-row metadata. */
export const execute = task(
  { name: "snowflake.execute", retry: SNOWFLAKE_REQUEST_RETRY },
  executeImpl,
);
