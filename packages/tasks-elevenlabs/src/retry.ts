import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

// Vendor retries are OFF (every SDK request passes `maxRetries: 0`): the durable
// task retry is the single source of truth so each attempt is one observable run
// (ADR-0005). Three policies cover the shapes of ElevenLabs work.

/**
 * Reads and normalized deletes (`listVoices`, `deleteVoice`, `getDubbing`,
 * `exportDubbing`, `deleteDubbing`): retry transient 5xx / rate limits. Deletes
 * are safe to retry because the port normalizes an already-missing resource to
 * success rather than throwing.
 */
export const ELEVENLABS_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Media generation and non-idempotent creates (`cloneVoice`, `createSpeech`,
 * `transformVoice`, `createSoundEffect`, `isolateAudio`, `createDubbing`): zero
 * retries so a replay cannot duplicate a resource or double-charge for
 * generation.
 */
export const ELEVENLABS_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};

/**
 * Fixed-interval poll cadence for `awaitDubbing`: re-run every 10s for up to an
 * hour. Mechanical cadence lives in tasks-core; see {@link awaitRetry}.
 */
export const ELEVENLABS_AWAIT_DUBBING_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1000,
});
