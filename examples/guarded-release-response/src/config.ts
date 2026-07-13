/**
 * Run configuration for the guarded-release-response workflow.
 *
 * Precedence is input over environment over defaults: a per-run override always
 * wins, then the process environment, then a small set of demo defaults. The
 * loader fails closed with actionable messages so a missing LaunchDarkly target,
 * Datadog monitor, PostHog query, or WorkOS event filter surfaces before any
 * vendor call runs.
 */

/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface GuardedReleaseInput {
  launchdarklyProjectKey?: string;
  launchdarklyFlagKey?: string;
  launchdarklyEnvironmentKey?: string;
  datadogMonitorId?: number;
  posthogQuery?: { [key: string]: unknown };
  posthogClientQueryId?: string;
  workosAfter?: string;
  workosRangeStart?: string;
  workosEventTypes?: string[];
  approvalMemberIds?: string[];
}

export interface GuardedReleaseConfig {
  launchdarklyProjectKey: string;
  launchdarklyFlagKey: string;
  launchdarklyEnvironmentKey: string;
  datadogMonitorId: number;
  posthogQuery: { [key: string]: unknown };
  posthogClientQueryId: string;
  workosAfter?: string;
  workosRangeStart?: string;
  workosEventTypes: string[];
  approvalMemberIds: string[];
}

/** Stable default correlation handle for the PostHog release query. */
const DEFAULT_CLIENT_QUERY_ID = "guarded-release-response";

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * Requires a LaunchDarkly project/flag/environment, a numeric Datadog monitor
 * ID, a valid JSON `POSTHOG_RELEASE_QUERY` (unless `posthogQuery` is passed),
 * and at least one WorkOS event type. Rejects supplying both a WorkOS cursor
 * (`workosAfter`) and a `workosRangeStart`, since the Events API accepts only
 * one anchor.
 */
export function loadConfig(
  input: GuardedReleaseInput = {},
  env: NodeJS.ProcessEnv = process.env,
): GuardedReleaseConfig {
  const launchdarklyProjectKey =
    input.launchdarklyProjectKey ?? env.LAUNCHDARKLY_PROJECT_KEY;
  const launchdarklyFlagKey =
    input.launchdarklyFlagKey ?? env.LAUNCHDARKLY_FLAG_KEY;
  const launchdarklyEnvironmentKey =
    input.launchdarklyEnvironmentKey ?? env.LAUNCHDARKLY_ENVIRONMENT_KEY;
  if (!launchdarklyProjectKey || !launchdarklyFlagKey || !launchdarklyEnvironmentKey) {
    throw new Error(
      "LaunchDarkly target incomplete. Set LAUNCHDARKLY_PROJECT_KEY, " +
        "LAUNCHDARKLY_FLAG_KEY, and LAUNCHDARKLY_ENVIRONMENT_KEY (or pass them to " +
        "release.guardAndRespond).",
    );
  }

  const datadogMonitorId =
    input.datadogMonitorId ?? numberFromEnv(env.DATADOG_MONITOR_ID);
  if (datadogMonitorId === undefined || !Number.isInteger(datadogMonitorId)) {
    throw new Error(
      "No Datadog monitor configured. Set DATADOG_MONITOR_ID to an integer or " +
        "pass { datadogMonitorId }.",
    );
  }

  const posthogQuery = input.posthogQuery ?? parseQuery(env.POSTHOG_RELEASE_QUERY);

  const workosEventTypes =
    input.workosEventTypes ?? splitList(env.WORKOS_EVENT_TYPES);
  if (workosEventTypes.length === 0) {
    throw new Error(
      "No WorkOS event types configured. Set WORKOS_EVENT_TYPES (comma-separated) " +
        "or pass { workosEventTypes } with at least one type.",
    );
  }

  const workosAfter = input.workosAfter ?? undefinedIfEmpty(env.WORKOS_AFTER);
  const workosRangeStart =
    input.workosRangeStart ?? undefinedIfEmpty(env.WORKOS_RANGE_START);
  if (workosAfter !== undefined && workosRangeStart !== undefined) {
    throw new Error(
      "Provide either a WorkOS cursor (workosAfter) or a range start " +
        "(workosRangeStart), not both.",
    );
  }

  return {
    launchdarklyProjectKey,
    launchdarklyFlagKey,
    launchdarklyEnvironmentKey,
    datadogMonitorId,
    posthogQuery,
    posthogClientQueryId:
      input.posthogClientQueryId ??
      undefinedIfEmpty(env.POSTHOG_CLIENT_QUERY_ID) ??
      DEFAULT_CLIENT_QUERY_ID,
    workosAfter,
    workosRangeStart,
    workosEventTypes,
    approvalMemberIds:
      input.approvalMemberIds ?? splitList(env.APPROVAL_MEMBER_IDS),
  };
}

function parseQuery(raw: string | undefined): { [key: string]: unknown } {
  if (!raw || raw.trim() === "") {
    throw new Error(
      "No PostHog query configured. Set POSTHOG_RELEASE_QUERY to a JSON object " +
        "or pass { posthogQuery }.",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `POSTHOG_RELEASE_QUERY is not valid JSON: ${(err as Error).message}`,
    );
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("POSTHOG_RELEASE_QUERY must be a JSON object.");
  }
  return parsed as { [key: string]: unknown };
}

function numberFromEnv(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function undefinedIfEmpty(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  return value;
}
