import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_REQUEST_RETRY } from "./retry.js";
import type { StatementRef, SubmitStatementInput } from "./types.js";

/**
 * Raw implementation of snowflake.submitStatement. Always submits
 * asynchronously (async: true) so the statement returns a handle immediately;
 * the caller then drives it with getStatementStatus / awaitStatement /
 * getStatementResults. Returns only the durable reference (handle + request ID).
 * Replay-safe: the caller UUID plus retry=true dedupes a resent submission.
 */
export async function submitStatementImpl(
  ctx: TaskContext,
  input: SubmitStatementInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<StatementRef> {
  const result = await deps.snowflake.submit(input, { async: true });
  return { statementHandle: result.statementHandle, requestId: result.requestId };
}

/** Start an asynchronous statement and return its handle. */
export const submitStatement = task(
  { name: "snowflake.submitStatement", retry: SNOWFLAKE_REQUEST_RETRY },
  submitStatementImpl,
);
