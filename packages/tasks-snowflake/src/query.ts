import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_REQUEST_RETRY } from "./retry.js";
import type { QueryInput, StatementResult } from "./types.js";

const DEFAULT_MAX_ROWS = 10_000;

/**
 * Raw implementation of snowflake.query. Submits synchronously (async: false)
 * and expects a completed result set. If Snowflake could not finish in the
 * statement timeout it answers 202 (a running handle with no rows); rather than
 * silently returning nothing, query rejects that and points the caller at the
 * asynchronous submit/await lifecycle. Returns only the first bounded partition,
 * trimmed to maxRows so a single query task can never return an unbounded set.
 */
export async function queryImpl(
  ctx: TaskContext,
  input: QueryInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<StatementResult> {
  const maxRows = input.maxRows ?? DEFAULT_MAX_ROWS;
  const result = await deps.snowflake.submit(input, { async: false });
  if ("rows" in result) {
    return { ...result, rows: result.rows.slice(0, maxRows) };
  }
  throw new Error(
    `Snowflake query ${result.statementHandle} did not complete synchronously. ` +
      `Use snowflake.submitStatement + snowflake.awaitStatement + snowflake.getStatementResults ` +
      `for statements that exceed the synchronous timeout.`,
  );
}

/** Run a read-only statement synchronously and return bounded rows. */
export const query = task({ name: "snowflake.query", retry: SNOWFLAKE_REQUEST_RETRY }, queryImpl);
