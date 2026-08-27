import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_NO_RETRY } from "./retry.js";
import type { IdentifyInput, IngestionResult } from "./types.js";

/**
 * Raw implementation of posthog.identify — set person properties via a
 * `$identify` event. Thin typed delegation; the port maps `properties` to `$set`
 * and `propertiesSetOnce` to `$set_once`. Zero retries: ingestion replay is not
 * guaranteed to deduplicate.
 */
export async function identifyImpl(
  ctx: TaskContext,
  input: IdentifyInput,
  deps: PostHogDeps = defaultDeps,
): Promise<IngestionResult> {
  await deps.posthog.identify(input);
  return { accepted: true, eventCount: 1 };
}

/** Attach person properties to a distinct id. */
export const identify = task(
  { name: "posthog.identify", retry: POSTHOG_NO_RETRY },
  identifyImpl,
);
