import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

// Vendor retries are OFF (the port constructs the `twilio` client with
// `autoRetry: false`): the durable task retry is the single source of truth so
// every attempt is one observable run (ADR-0005). Communication and
// verification writes carry ZERO retries because a network blip must never
// silently send a second SMS, post a duplicate conversation message, or start a
// second verification. Reads and webhook verification retry transient
// 5xx / 429 / network errors; delivery polling uses a fixed-interval await.

/** Reads (getMessage, listMessages, listConversationMessages) and webhook verification. */
export const TWILIO_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Communication and verification writes (sendMessage, cancelScheduledMessage,
 * replyToConversation, startVerification, checkVerification): zero retries so a
 * transient failure can't duplicate an outbound message or verification.
 */
export const TWILIO_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};

/**
 * Fixed-interval poll for `awaitMessageDelivery`: re-run every 10s for up to 30
 * minutes. Mechanical cadence lives in tasks-core; see {@link awaitRetry}.
 */
export const TWILIO_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 30 * 60 * 1_000,
});
