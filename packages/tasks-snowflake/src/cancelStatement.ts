import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_REQUEST_RETRY } from "./retry.js";
import type { CancelStatementInput, CancelStatementResult } from "./types.js";

/**
 * Raw implementation of snowflake.cancelStatement. Requests cancellation of a
 * running statement and returns the durable reference plus canceled: true. The
 * operation is convergent and replay-safe: cancelling an already-terminal or
 * unknown statement still resolves to the "not running" goal, so a retried
 * cancel never errors.
 */
export async function cancelStatementImpl(
  ctx: TaskContext,
  input: CancelStatementInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<CancelStatementResult> {
  return deps.snowflake.cancel(input);
}

/** Cancel a running statement (idempotent, convergent). */
export const cancelStatement = task(
  { name: "snowflake.cancelStatement", retry: SNOWFLAKE_REQUEST_RETRY },
  cancelStatementImpl,
);
