import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SnowflakeDeps } from "./client.js";
import { SNOWFLAKE_REQUEST_RETRY } from "./retry.js";
import type { GetStatementResultsInput, StatementResult } from "./types.js";

const DEFAULT_PARTITION = 0;
const DEFAULT_MAX_BYTES = 3_500_000;

/**
 * Raw implementation of snowflake.getStatementResults. Fetches exactly one
 * bounded result partition (default 0) and never concatenates partitions, so a
 * single task result stays a JSON-serializable, size-bounded page. A partition
 * larger than maxBytes (default 3.5 MB) fails with partition guidance rather
 * than returning an oversized payload.
 */
export async function getStatementResultsImpl(
  ctx: TaskContext,
  input: GetStatementResultsInput,
  deps: SnowflakeDeps = defaultDeps,
): Promise<StatementResult> {
  return deps.snowflake.results({
    statementHandle: input.statementHandle,
    requestId: input.requestId,
    partition: input.partition ?? DEFAULT_PARTITION,
    maxBytes: input.maxBytes ?? DEFAULT_MAX_BYTES,
  });
}

/** Fetch one bounded result partition. */
export const getStatementResults = task(
  { name: "snowflake.getStatementResults", retry: SNOWFLAKE_REQUEST_RETRY },
  getStatementResultsImpl,
);
