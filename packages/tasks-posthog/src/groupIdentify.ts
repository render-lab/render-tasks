import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_NO_RETRY } from "./retry.js";
import type { GroupIdentifyInput, IngestionResult } from "./types.js";

/**
 * Raw implementation of posthog.groupIdentify — set group properties via a
 * `$groupidentify` event. Thin typed delegation. Zero retries: ingestion replay
 * is not guaranteed to deduplicate.
 */
export async function groupIdentifyImpl(
  ctx: TaskContext,
  input: GroupIdentifyInput,
  deps: PostHogDeps = defaultDeps,
): Promise<IngestionResult> {
  await deps.posthog.groupIdentify(input);
  return { accepted: true, eventCount: 1 };
}

/** Attach properties to a group. */
export const groupIdentify = task(
  { name: "posthog.groupIdentify", retry: POSTHOG_NO_RETRY },
  groupIdentifyImpl,
);
