import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry, type GateState } from "@render-lab/tasks-core";
import type { ImportStatus, IndexStatus } from "./types.js";

// Vendor retries are off (the SDK is constructed with `maxRetries: 0`): the
// durable task retry is the single source of truth so every attempt is one
// observable run (ADR-0005). Four policies cover the shapes of Pinecone work.

/**
 * Reads, deterministic upserts (stable vector IDs overwrite the same records),
 * find-or-create, convergent updates, deletes, and cancels: retry transient
 * 5xx / rate limits. Replay is safe because the outcome converges.
 */
export const PINECONE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Creates/launches without a stable recoverable identity (`startImport`): zero
 * retries so a network blip can't silently launch a second import. The durable
 * task still records the single attempt.
 */
export const PINECONE_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};

/**
 * Fixed-interval poll for `provisionIndex`: re-run every 15s for up to 20
 * minutes while an index initializes. Mechanical cadence lives in tasks-core;
 * see {@link awaitRetry}.
 */
export const PINECONE_PROVISION_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 20 * 60 * 1_000,
});

/**
 * Fixed-interval poll for `awaitImport`: re-run every 30s for up to 24 hours
 * while a bulk import runs.
 */
export const PINECONE_IMPORT_RETRY: Retry = awaitRetry({
  everyMs: 30_000,
  forMs: 24 * 60 * 60 * 1_000,
});

/**
 * Gate an index-provision poll: `Ready` is done, `Terminating` is a terminal
 * failure a human should see, everything else keeps waiting.
 */
export function classifyIndex(status: IndexStatus): GateState {
  switch (status) {
    case "Ready":
      return "done";
    case "Terminating":
      return "fail";
    case "Initializing":
    case "ScalingUp":
    case "ScalingDown":
    case "Unknown":
      return "wait";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

/**
 * Gate a bulk-import poll: `Completed` is done, `Failed`/`Cancelled` are
 * terminal failures, everything else keeps waiting.
 */
export function classifyImport(status: ImportStatus): GateState {
  switch (status) {
    case "Completed":
      return "done";
    case "Failed":
    case "Cancelled":
      return "fail";
    case "Pending":
    case "InProgress":
    case "Unknown":
      return "wait";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}
