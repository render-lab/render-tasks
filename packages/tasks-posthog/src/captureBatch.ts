import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PostHogDeps } from "./client.js";
import { POSTHOG_NO_RETRY } from "./retry.js";
import type { CaptureBatchInput, IngestionResult } from "./types.js";

/** Batch size bounds and the serialized-body ceiling (below the 4 MB limit). */
export const MIN_BATCH_EVENTS = 1;
export const MAX_BATCH_EVENTS = 500;
export const MAX_BATCH_BODY_BYTES = 3_500_000;

/**
 * Raw implementation of posthog.captureBatch — ingest 1..500 events in one
 * request. Enforces the batch count and a serialized-body byte ceiling before
 * delegating so an oversized payload never crosses the boundary. Zero retries
 * for the same replay-safety reason as `capture`.
 */
export async function captureBatchImpl(
  ctx: TaskContext,
  input: CaptureBatchInput,
  deps: PostHogDeps = defaultDeps,
): Promise<IngestionResult> {
  const count = input.events.length;
  if (count < MIN_BATCH_EVENTS || count > MAX_BATCH_EVENTS) {
    throw new Error(
      `captureBatch accepts ${MIN_BATCH_EVENTS}..${MAX_BATCH_EVENTS} events, received ${count}.`,
    );
  }
  const bodyBytes = Buffer.byteLength(JSON.stringify(input.events), "utf8");
  if (bodyBytes > MAX_BATCH_BODY_BYTES) {
    throw new Error(
      `captureBatch serialized body is ${bodyBytes} bytes, above the limit of ${MAX_BATCH_BODY_BYTES}. Send fewer events per batch.`,
    );
  }
  await deps.posthog.captureBatch(input);
  return { accepted: true, eventCount: count };
}

/** Ingest a bounded batch of analytics events. */
export const captureBatch = task(
  { name: "posthog.captureBatch", retry: POSTHOG_NO_RETRY },
  captureBatchImpl,
);
