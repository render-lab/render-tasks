import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_NO_RETRY } from "./retry.js";
import type { CaptureInput, IngestionResult } from "./types.js";

/**
 * Raw implementation of posthog.capture — ingest a single event. Thin typed
 * delegation to the port; returns a JSON-serializable acknowledgement. Ingestion
 * runs under zero retries: an optional `eventId` does not prove every replay
 * deduplicates, so a retried attempt could double-count.
 */
export async function captureImpl(
  ctx: TaskContext,
  input: CaptureInput,
  deps: PostHogDeps = defaultDeps,
): Promise<IngestionResult> {
  await deps.posthog.capture(input);
  return { accepted: true, eventCount: 1 };
}

/** Ingest a single analytics event. */
export const capture = task(
  { name: "posthog.capture", retry: POSTHOG_NO_RETRY },
  captureImpl,
);
