import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * Retry policy for the Render API — covers transient 5xx, rate limits, and
 * network blips on the fire/read verbs (`triggerDeploy`, `scaleService`,
 * `suspendService`, `resumeService`, `getService`). Backoff over ~1s, 2s, 4s.
 * Vendor retries are off, so this is the single source of truth (ADR-0005).
 *
 * Note: `triggerDeploy` is NOT idempotent — a retry after a network failure can
 * kick a second deploy. Render coalesces concurrent deploys of the same commit,
 * but where exactness matters, trigger once and use `render.awaitDeploy` (its own
 * task) to wait, rather than relying on this retry to re-fire the trigger.
 */
export const RENDER_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Durable "wait until a deploy is live/failed" policy for `render.awaitDeploy`.
 * SDK 0.6.0 has no native sleep/await, so the task polls by throwing and this
 * fixed-interval retry re-runs it — every 15s for up to ~30m (120 attempts).
 * A read-only poll, so re-running the whole task is safe.
 */
export const AWAIT_DEPLOY_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 30 * 60 * 1000,
});

/**
 * Durable "create a data primitive / private service, then wait until ready"
 * policy for `render.provisionPostgres`, `render.provisionKeyValue`, and
 * `render.createPrivateService`. Every 15s for up to ~20m (80 attempts).
 *
 * The create is made idempotent by `name` (find-or-create), so re-running the
 * whole task while it polls does NOT provision a duplicate — it finds the
 * in-flight resource and keeps waiting.
 */
export const PROVISION_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 20 * 60 * 1000,
});
