import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_REQUEST_RETRY } from "./retry.js";
import type { GetStatementStatusInput, StatementStatusResult } from "./types.js";

/**
 * Raw implementation of snowflake.getStatementStatus. A single idempotent read
 * of a statement's terminal-or-running state, carrying both the handle and the
 * original request ID. Never throws on a failed/canceled statement — it reports
 * the status so a caller can branch on it (awaitStatement is the throwing
 * variant used for polling).
 */
export async function getStatementStatusImpl(
  ctx: TaskContext,
  input: GetStatementStatusInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<StatementStatusResult> {
  return deps.snowflake.status(input);
}

/** Read a statement's current status once. */
export const getStatementStatus = task(
  { name: "snowflake.getStatementStatus", retry: SNOWFLAKE_REQUEST_RETRY },
  getStatementStatusImpl,
);
