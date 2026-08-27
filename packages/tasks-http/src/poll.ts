import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, getJsonPath, type HttpDeps } from "./client.js";
import { POLL_RETRY } from "./retry.js";
import type { Json, PollInput, PollMatch, PollResult } from "./types.js";

function isJsonContentType(contentType: string | null | undefined): boolean {
  return !!contentType && contentType.toLowerCase().includes("application/json");
}

/** Evaluate the declarative `until` predicate against one response (pure). */
export function matches(until: PollMatch, status: number, json: Json | undefined): boolean {
  if (until.status !== undefined && status !== until.status) return false;
  if (until.jsonEquals) {
    const actual = getJsonPath(json, until.jsonEquals.path);
    if (JSON.stringify(actual) !== JSON.stringify(until.jsonEquals.value)) {
      return false;
    }
  }
  // An empty predicate never matches — require at least one condition.
  if (until.status === undefined && !until.jsonEquals) return false;
  return true;
}

/**
 * Raw implementation of http.poll — a durable "wait until a condition is met".
 *
 * SDK 0.6.0 has no native sleep/await, so this does one fetch per attempt and
 * throws when the `until` predicate is not yet satisfied; the durable
 * `POLL_RETRY` policy re-runs it until the condition holds (or retries run out).
 */
export async function pollImpl(
  ctx: TaskContext,
  input: PollInput,
  deps: HttpDeps = defaultDeps,
): Promise<PollResult> {
  const method = input.method ?? "GET";
  const res = await deps.http.fetch(input.url, {
    method,
    headers: { ...(input.headers ?? {}) },
  });
  const text = await res.text();
  let json: Json | undefined;
  if (isJsonContentType(res.headers.get("content-type"))) {
    try {
      json = JSON.parse(text) as Json;
    } catch {
      json = undefined;
    }
  }
  if (!matches(input.until, res.status, json)) {
    throw new Error(
      `http.poll: condition not met (status ${res.status})`,
    );
  }
  const result: PollResult = { status: res.status, body: text, matched: true };
  if (json !== undefined) result.json = json;
  return result;
}

/** Block until the response matches `until`. */
export const poll = task({ name: "http.poll", retry: POLL_RETRY }, pollImpl);
