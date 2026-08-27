import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, enforceResultBytes, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { QueryInput, QueryResult } from "./types.js";

/**
 * Raw implementation of sanity.query. Runs a GROQ query with named params and
 * returns the result byte-bounded against the 4 MB task-result cap. A read, so
 * replay under SANITY_RETRY is safe.
 */
export async function queryImpl(
  ctx: TaskContext,
  input: QueryInput,
  deps: SanityDeps = defaultDeps,
): Promise<QueryResult> {
  const result = await deps.sanity.query(input.query, input.params ?? {});
  enforceResultBytes(result, "sanity.query");
  return { result };
}

/** Run a GROQ query against the Content Lake. */
export const query = task({ name: "sanity.query", retry: SANITY_RETRY }, queryImpl);
