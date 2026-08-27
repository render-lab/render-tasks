import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_READ_RETRY } from "./retry.js";
import type {
  GetSandboxMetricsInput,
  GetSandboxMetricsResult,
} from "./types.js";

/** Default and maximum number of metric samples returned. */
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1_000;

/**
 * Raw implementation of e2b.getSandboxMetrics. The port maps every sample's
 * `Date` to an ISO string; this sorts by timestamp ascending before slicing to
 * `limit` (default 100, capped at 1,000) so a truncated page is always the
 * earliest window, with collection metadata describing the truncation.
 */
export async function getSandboxMetricsImpl(
  ctx: TaskContext,
  input: GetSandboxMetricsInput,
  deps: E2BDeps = defaultDeps,
): Promise<GetSandboxMetricsResult> {
  const limit = Math.min(Math.max(input.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const all = await deps.e2b.getSandboxMetrics(input.sandboxId, input.start, input.end);
  const sorted = [...all].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const metrics = sorted.slice(0, limit);
  return {
    sandboxId: input.sandboxId,
    metrics,
    page: {
      returned: metrics.length,
      available: all.length,
      limit,
      truncated: metrics.length < all.length,
    },
  };
}

/** Read a bounded, time-ordered page of sandbox metrics. */
export const getSandboxMetrics = task(
  { name: "e2b.getSandboxMetrics", retry: E2B_READ_RETRY },
  getSandboxMetricsImpl,
);
