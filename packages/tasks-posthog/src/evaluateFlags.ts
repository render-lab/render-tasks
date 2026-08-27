import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_RETRY } from "./retry.js";
import type { EvaluateFlagsInput, EvaluateFlagsResult } from "./types.js";

/**
 * Raw implementation of posthog.evaluateFlags — evaluate all feature flags for a
 * distinct id. Read-only, so it runs under transient retry. Thin typed
 * delegation; the port maps the raw flag envelope into a stable DTO list.
 */
export async function evaluateFlagsImpl(
  ctx: TaskContext,
  input: EvaluateFlagsInput,
  deps: PostHogDeps = defaultDeps,
): Promise<EvaluateFlagsResult> {
  return deps.posthog.evaluateFlags(input);
}

/** Evaluate feature flags for a distinct id. */
export const evaluateFlags = task(
  { name: "posthog.evaluateFlags", retry: POSTHOG_RETRY },
  evaluateFlagsImpl,
);
