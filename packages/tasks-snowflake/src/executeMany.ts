import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_REQUEST_RETRY } from "./retry.js";
import { buildMultiStatement } from "./sql.js";
import type { ExecuteManyInput, ExecuteManyResult } from "./types.js";

/**
 * Raw implementation of snowflake.executeMany. Joins the statements into one
 * multi-statement submission and sends MULTI_STATEMENT_COUNT so Snowflake runs
 * them in one request, returning each child statement handle. Replay-safe via
 * the caller UUID and retry=true.
 */
export async function executeManyImpl(
  ctx: TaskContext,
  input: ExecuteManyInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<ExecuteManyResult> {
  const { statement, statementCount } = buildMultiStatement(input.statements);
  const result = await deps.snowflake.submit(
    {
      statement,
      requestId: input.requestId,
      timeoutSeconds: input.timeoutSeconds,
      database: input.database,
      schema: input.schema,
      warehouse: input.warehouse,
      role: input.role,
    },
    { async: false, multiStatementCount: statementCount },
  );
  if ("statementHandles" in result) {
    return result;
  }
  throw new Error(
    `Snowflake executeMany expected a multi-statement result for ` +
      `${statementCount} statements but received a single-statement response ` +
      `(${result.statementHandle}).`,
  );
}

/** Run several statements in one multi-statement submission. */
export const executeMany = task(
  { name: "snowflake.executeMany", retry: SNOWFLAKE_REQUEST_RETRY },
  executeManyImpl,
);
