import { awaitRetry } from "@render-lab/tasks-core";
import type { Retry } from "@renderinc/sdk/workflows";

/**
 * General retry for synchronous WorkOS calls — reads (directories, users,
 * groups, events) and replay-safe convergent writes (`updateOrganization`
 * absolute patch, `revokeInvitation` which normalizes already-revoked/absent).
 * Backoff over ~1s, 2s, 4s. Vendor retries are off; this durable policy is the
 * single source of truth (ADR-0005).
 */
export const WORKOS_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for non-idempotent creates (`createOrganization`,
 * `createInvitation`, `createPortalLink`). WorkOS exposes no proven request
 * idempotency key — `externalId` is not treated as one — so a retried attempt
 * would duplicate external work (a second org, invitation, or short-lived link).
 */
export const WORKOS_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};

/**
 * Fixed-interval await cadence for `awaitEvent`'s poll-by-throwing loop: poll
 * every 10s for up to 1 hour before giving up.
 */
export const WORKOS_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1_000,
});
