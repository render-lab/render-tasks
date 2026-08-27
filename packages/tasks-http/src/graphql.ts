import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HttpDeps } from "./client.js";
import { HTTP_RETRY } from "./retry.js";
import type { GraphqlInput, GraphqlResult, Json } from "./types.js";

/**
 * Raw implementation of http.graphql.
 *
 * POSTs `{ query, variables, operationName }` as JSON to `url` via
 * `deps.http.fetch`, parses the JSON body, and returns the `{ data, errors }`
 * GraphQL envelope. It **throws** on a network error or a `status >= 500` so the
 * durable `HTTP_RETRY` fires; GraphQL-level `errors` in a 2xx body are returned
 * to the caller (they are not transient).
 */
export async function graphqlImpl(
  ctx: TaskContext,
  input: GraphqlInput,
  deps: HttpDeps = defaultDeps,
): Promise<GraphqlResult> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(input.headers ?? {}),
  };
  const body = JSON.stringify({
    query: input.query,
    variables: input.variables,
    operationName: input.operationName,
  });

  const res = await deps.http.fetch(input.url, { method: "POST", headers, body });

  if (res.status >= 500) {
    const detail = await res.text().catch(() => "");
    throw new Error(`http.graphql POST ${input.url} failed: ${res.status} ${detail}`.trim());
  }

  const text = await res.text();
  let envelope: { data?: Json; errors?: Json } = {};
  try {
    envelope = JSON.parse(text) as { data?: Json; errors?: Json };
  } catch {
    // Leave the envelope empty when the body is not valid JSON.
  }

  const result: GraphqlResult = {};
  if (envelope.data !== undefined) result.data = envelope.data;
  if (envelope.errors !== undefined) result.errors = envelope.errors;
  return result;
}

/** A GraphQL query/mutation that retries transient 5xx. */
export const graphql = task({ name: "http.graphql", retry: HTTP_RETRY }, graphqlImpl);
