import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_NO_RETRY } from "./retry.js";
import type { QueryRunDTO, RunQueryInput } from "./types.js";

/**
 * Raw implementation of posthog.runQuery — start an asynchronous HogQL query.
 * Requires a nonempty `clientQueryId` (the caller's stable correlation handle),
 * then delegates; the port forces `refresh: "force_async"` so the query runs in
 * the background and this task returns a `queryId` to await. Zero retries:
 * `clientQueryId` correlates but is not documented as a creation idempotency
 * key, so a retry could start a second run.
 */
export async function runQueryImpl(
  ctx: TaskContext,
  input: RunQueryInput,
  deps: PostHogDeps = defaultDeps,
): Promise<QueryRunDTO> {
  if (!input.clientQueryId || input.clientQueryId.trim() === "") {
    throw new Error("runQuery requires a nonempty clientQueryId.");
  }
  return deps.posthog.runQuery(input);
}

/** Start an async HogQL query and return its id. */
export const runQuery = task(
  { name: "posthog.runQuery", retry: POSTHOG_NO_RETRY },
  runQueryImpl,
);
