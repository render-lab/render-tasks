import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { loadConfig, type GuardedReleaseConfig } from "../src/config.js";
import {
  guardAndRespondImpl,
  type GuardedReleaseDeps,
} from "../src/pipeline.js";

// --- Canned vendor DTOs --------------------------------------------------

const monitor = {
  id: 7,
  name: "checkout-v2 error rate",
  type: "query alert",
  overallState: "OK" as const,
  message: "",
  query: "sum:errors{service:checkout}",
  tags: ["service:checkout"],
};

const queryRun = {
  queryId: "query-1",
  complete: false,
  error: false,
  errorMessage: null,
};

const queryResult = {
  queryId: "query-1",
  complete: true as const,
  error: false,
  errorMessage: null,
  results: { rows: [] },
  byteCount: 128,
};

const eventsPage = {
  data: [
    {
      id: "event_1",
      event: "dsync.user.created",
      createdAt: "2026-07-13T00:00:00Z",
      data: {},
      context: null,
    },
    {
      id: "event_2",
      event: "dsync.user.created",
      createdAt: "2026-07-13T00:01:00Z",
      data: {},
      context: null,
    },
  ],
  listMetadata: { before: null, after: null },
};

const incident = {
  id: "incident-1",
  title: "Guarded release",
  customerImpactScope: null,
  severity: null,
  status: "active" as const,
  createdAt: null,
  modifiedAt: null,
};

const approval = {
  id: "approval-1",
  projectKey: "proj",
  flagKey: "checkout-v2",
  environmentKey: "production",
  description: "Turn off checkout-v2",
  reviewStatus: "approved" as const,
  status: "pending" as const,
  creationDate: null,
  executionDate: null,
};

const config: GuardedReleaseConfig = {
  launchdarklyProjectKey: "proj",
  launchdarklyFlagKey: "checkout-v2",
  launchdarklyEnvironmentKey: "production",
  datadogMonitorId: 7,
  posthogQuery: { kind: "HogQLQuery", query: "select 1" },
  posthogClientQueryId: "cq-1",
  workosEventTypes: ["dsync.user.created"],
  approvalMemberIds: [],
};

/** Build a full set of fake operations; overrides replace individual entries. */
function makeDeps(over: Partial<GuardedReleaseDeps> = {}): GuardedReleaseDeps {
  return {
    getMonitor: vi.fn(async () => monitor),
    createIncident: vi.fn(async () => incident),
    awaitMonitorRecovery: vi.fn(async () => ({
      monitorId: 7,
      state: "OK" as const,
      recovered: true as const,
    })),
    runQuery: vi.fn(async () => queryRun),
    awaitQuery: vi.fn(async () => queryResult),
    listEvents: vi.fn(async () => eventsPage),
    createApprovalRequest: vi.fn(async () => approval),
    awaitApproval: vi.fn(async () => ({
      approvalRequestId: "approval-1",
      reviewStatus: "approved" as const,
    })),
    applyApprovalRequest: vi.fn(async () => ({
      approvalRequestId: "approval-1",
      status: "completed" as const,
    })),
    ...over,
  } as GuardedReleaseDeps;
}

describe("guarded-release-response config", () => {
  const baseEnv: NodeJS.ProcessEnv = {
    LAUNCHDARKLY_PROJECT_KEY: "proj",
    LAUNCHDARKLY_FLAG_KEY: "checkout-v2",
    LAUNCHDARKLY_ENVIRONMENT_KEY: "production",
    DATADOG_MONITOR_ID: "7",
    POSTHOG_RELEASE_QUERY: '{"kind":"HogQLQuery"}',
    WORKOS_EVENT_TYPES: "dsync.user.created,dsync.user.updated",
  };

  it("throws when the LaunchDarkly target is incomplete", () => {
    expect(() => loadConfig({}, { ...baseEnv, LAUNCHDARKLY_FLAG_KEY: "" })).toThrow(
      /LaunchDarkly target incomplete/,
    );
  });

  it("throws when the Datadog monitor ID is not an integer", () => {
    expect(() =>
      loadConfig({}, { ...baseEnv, DATADOG_MONITOR_ID: "not-a-number" }),
    ).toThrow(/Datadog monitor/);
  });

  it("throws on invalid POSTHOG_RELEASE_QUERY JSON", () => {
    expect(() =>
      loadConfig({}, { ...baseEnv, POSTHOG_RELEASE_QUERY: "{not json" }),
    ).toThrow(/not valid JSON/);
  });

  it("throws when no WorkOS event type is configured", () => {
    expect(() => loadConfig({}, { ...baseEnv, WORKOS_EVENT_TYPES: "" })).toThrow(
      /No WorkOS event types/,
    );
  });

  it("rejects supplying both a WorkOS cursor and range start", () => {
    expect(() =>
      loadConfig(
        { workosAfter: "cursor_1", workosRangeStart: "2026-07-01T00:00:00Z" },
        baseEnv,
      ),
    ).toThrow(/not both/);
  });

  it("lets input override the environment", () => {
    const cfg = loadConfig({ launchdarklyFlagKey: "from-input" }, baseEnv);
    expect(cfg.launchdarklyFlagKey).toBe("from-input");
    expect(cfg.launchdarklyProjectKey).toBe("proj");
    expect(cfg.workosEventTypes).toEqual([
      "dsync.user.created",
      "dsync.user.updated",
    ]);
  });
});

describe("guarded-release-response composition", () => {
  it("takes no action when the monitor is OK", async () => {
    const createIncidentFn = vi.fn(async () => incident);
    const createApprovalRequestFn = vi.fn(async () => approval);
    const deps = makeDeps({
      getMonitor: vi.fn(async () => ({ ...monitor, overallState: "OK" as const })),
      createIncident: createIncidentFn,
      createApprovalRequest: createApprovalRequestFn,
    });

    const result = await guardAndRespondImpl(fakeCtx(), config, deps);

    expect(createIncidentFn).not.toHaveBeenCalled();
    expect(createApprovalRequestFn).not.toHaveBeenCalled();
    expect(result).toEqual({
      action: "none",
      monitorState: "OK",
      queryId: "query-1",
      affectedEventCount: 2,
      incidentId: null,
      approvalRequestId: null,
      recovered: false,
    });
  });

  it("opens an incident, gets approval, applies it, and waits for recovery on Alert", async () => {
    const createApprovalRequest = vi.fn(async () => approval);
    const applyApprovalRequest = vi.fn(async () => ({
      approvalRequestId: "approval-1",
      status: "completed" as const,
    }));
    const deps = makeDeps({
      getMonitor: vi.fn(async () => ({ ...monitor, overallState: "Alert" as const })),
      createApprovalRequest,
      applyApprovalRequest,
    });

    const result = await guardAndRespondImpl(fakeCtx(), config, deps);

    expect(createApprovalRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        projectKey: "proj",
        flagKey: "checkout-v2",
        environmentKey: "production",
        instructions: [{ kind: "turnFlagOff" }],
      }),
      expect.anything(),
    );
    expect(applyApprovalRequest).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      action: "flag-disabled",
      monitorState: "Alert",
      queryId: "query-1",
      affectedEventCount: 2,
      incidentId: "incident-1",
      approvalRequestId: "approval-1",
      recovered: true,
    });
  });

  it("propagates a pending approval before applying or awaiting recovery", async () => {
    const applyApprovalRequest = vi.fn(async () => ({
      approvalRequestId: "approval-1",
      status: "completed" as const,
    }));
    const awaitMonitorRecovery = vi.fn(async () => ({
      monitorId: 7,
      state: "OK" as const,
      recovered: true as const,
    }));
    const deps = makeDeps({
      getMonitor: vi.fn(async () => ({ ...monitor, overallState: "Alert" as const })),
      awaitApproval: vi.fn(async () => {
        throw new Error("LaunchDarkly approval request apr-1 is still pending.");
      }),
      applyApprovalRequest,
      awaitMonitorRecovery,
    });

    await expect(guardAndRespondImpl(fakeCtx(), config, deps)).rejects.toThrow(/still pending/);
    expect(applyApprovalRequest).not.toHaveBeenCalled();
    expect(awaitMonitorRecovery).not.toHaveBeenCalled();
  });

  it("propagates a declined approval terminal error before applying", async () => {
    const applyApprovalRequest = vi.fn(async () => ({
      approvalRequestId: "approval-1",
      status: "completed" as const,
    }));
    const deps = makeDeps({
      getMonitor: vi.fn(async () => ({ ...monitor, overallState: "Alert" as const })),
      awaitApproval: vi.fn(async () => {
        throw new Error("LaunchDarkly approval request apr-1 was declined.");
      }),
      applyApprovalRequest,
    });

    await expect(guardAndRespondImpl(fakeCtx(), config, deps)).rejects.toThrow(/declined/);
    expect(applyApprovalRequest).not.toHaveBeenCalled();
  });
});
