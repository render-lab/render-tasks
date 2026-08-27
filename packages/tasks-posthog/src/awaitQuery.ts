import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { validateByteLimit } from "@render-lab/tasks-core";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_QUERY_RETRY } from "./retry.js";
import type { AwaitQueryInput, QueryResultDTO } from "./types.js";

/** Default and hard-ceiling byte budgets for a returned query result. */
export const DEFAULT_QUERY_RESULT_BYTES = 1_000_000;
export const MAX_QUERY_RESULT_BYTES = 3_500_000;

/**
 * Raw implementation of posthog.awaitQuery — block until an async query
 * completes. Poll-by-throwing: throw a progress error while the query is still
 * running so the fixed-interval durable retry re-polls; throw a distinct
 * terminal error when the query fails so a failure is never retried as ordinary
 * progress. On success, reject a result above `maxResultBytes` (default 1 MB,
 * hard-capped at 3.5 MB) rather than letting an oversized payload cross the task
 * boundary, and otherwise return the bounded result.
 */
export async function awaitQueryImpl(
  ctx: TaskContext,
  input: AwaitQueryInput,
  deps: PostHogDeps = defaultDeps,
): Promise<QueryResultDTO> {
  const limit = validateByteLimit(
    input.maxResultBytes ?? DEFAULT_QUERY_RESULT_BYTES,
    MAX_QUERY_RESULT_BYTES,
  );
  const state = await deps.posthog.getQuery(input);
  if (state.error) {
    throw new Error(
      `PostHog query ${input.queryId} failed: ${state.errorMessage ?? "unknown error"}.`,
    );
  }
  if (!state.complete) {
    throw new Error(`PostHog query ${input.queryId} is still running.`);
  }
  const result = state as QueryResultDTO;
  if (result.byteCount > limit) {
    throw new Error(
      `PostHog query ${input.queryId} result is ${result.byteCount} bytes, which exceeds maxResultBytes of ${limit}. Narrow the query or request fewer rows.`,
    );
  }
  return result;
}

/** Block until an async query completes, bounded by bytes. */
export const awaitQuery = task(
  { name: "posthog.awaitQuery", retry: POSTHOG_QUERY_RETRY },
  awaitQueryImpl,
);
