import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_AWAIT_RETRY } from "./retry.js";
import type { AwaitStatementInput, StatementStatusResult } from "./types.js";

/**
 * Raw implementation of snowflake.awaitStatement. Poll-by-throwing: read the
 * status once, return it when the statement has succeeded, throw a progress
 * error while it is still running so the fixed-interval durable retry re-polls,
 * and throw a terminal error for failed/canceled so a failure is surfaced
 * instead of being re-polled as ordinary progress. The status switch is
 * exhaustive.
 */
export async function awaitStatementImpl(
  ctx: TaskContext,
  input: AwaitStatementInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<StatementStatusResult> {
  const result = await deps.snowflake.status(input);
  switch (result.status) {
    case "succeeded":
      return result;
    case "running":
      throw new Error(`Snowflake statement ${input.statementHandle} is still running.`);
    case "failed":
    case "canceled":
      throw new Error(
        `Snowflake statement ${input.statementHandle} ended with status ${result.status}` +
          `${result.code ? ` (${result.code})` : ""}${result.message ? `: ${result.message}` : ""}.`,
      );
    default: {
      const exhaustive: never = result.status;
      throw new Error(`Unknown Snowflake statement status: ${exhaustive}`);
    }
  }
}

/** Block until a statement succeeds, or throw on failure. */
export const awaitStatement = task(
  { name: "snowflake.awaitStatement", retry: SNOWFLAKE_AWAIT_RETRY },
  awaitStatementImpl,
);
