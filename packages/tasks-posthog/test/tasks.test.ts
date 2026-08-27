import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { captureImpl } from "../src/capture.js";
import { captureBatchImpl, MAX_BATCH_EVENTS } from "../src/captureBatch.js";
import { identifyImpl } from "../src/identify.js";
import { groupIdentifyImpl } from "../src/groupIdentify.js";
import { evaluateFlagsImpl } from "../src/evaluateFlags.js";
import { createFeatureFlagImpl } from "../src/createFeatureFlag.js";
import { updateFeatureFlagImpl } from "../src/updateFeatureFlag.js";
import { runQueryImpl } from "../src/runQuery.js";
import { awaitQueryImpl } from "../src/awaitQuery.js";
import { createExportImpl } from "../src/createExport.js";
import { awaitExportImpl } from "../src/awaitExport.js";
import { createAnnotationImpl } from "../src/createAnnotation.js";
import type { PostHogDeps, PostHogPort } from "../src/client.js";
import type {
  AnnotationDTO,
  CaptureInput,
  EvaluateFlagsResult,
  ExportRunDTO,
  FeatureFlagDTO,
  QueryResultDTO,
  QueryRunDTO,
} from "../src/types.js";

const flag: FeatureFlagDTO = {
  id: 7,
  key: "beta",
  name: "Beta",
  active: true,
  filters: {},
  rolloutPercentage: 50,
};

/** Full PostHogPort with vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<PostHogPort> = {}): PostHogPort {
  return {
    capture: vi.fn(async () => undefined),
    captureBatch: vi.fn(async () => undefined),
    identify: vi.fn(async () => undefined),
    groupIdentify: vi.fn(async () => undefined),
    evaluateFlags: vi.fn(
      async (): Promise<EvaluateFlagsResult> => ({ flags: [] }),
    ),
    createFeatureFlag: vi.fn(async () => flag),
    updateFeatureFlag: vi.fn(async () => flag),
    runQuery: vi.fn(
      async (): Promise<QueryRunDTO> => ({
        queryId: "q-1",
        complete: false,
        error: false,
        errorMessage: null,
      }),
    ),
    getQuery: vi.fn(
      async (): Promise<QueryResultDTO> => ({
        queryId: "q-1",
        complete: true,
        error: false,
        errorMessage: null,
        results: [{ count: 1 }],
        byteCount: 12,
      }),
    ),
    createExport: vi.fn(
      async (): Promise<ExportRunDTO> => ({
        exportId: "e-1",
        status: "pending",
      }),
    ),
    getExport: vi.fn(async () => ({
      exportId: "e-1",
      status: "completed" as const,
      downloadUrl: "https://us.posthog.com/download/e-1",
    })),
    createAnnotation: vi.fn(
      async (): Promise<AnnotationDTO> => ({
        id: 3,
        content: "deploy",
        dateMarker: "2026-07-13T00:00:00Z",
        scope: "project",
      }),
    ),
    ...overrides,
  };
}

function fakeDeps(overrides: Partial<PostHogPort> = {}): PostHogDeps {
  return { posthog: stubPort(overrides) };
}

describe("ingestion tasks", () => {
  it("capture delegates once and acknowledges one event", async () => {
    const capture = vi.fn(async () => undefined);
    const input: CaptureInput = {
      event: "signed_up",
      distinctId: "user-1",
      eventId: "evt-1",
    };
    const result = await captureImpl(fakeCtx(), input, fakeDeps({ capture }));
    expect(result).toEqual({ accepted: true, eventCount: 1 });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(input);
    // Optional eventId is preserved through the delegation.
    expect(capture.mock.calls[0]![0]).toMatchObject({ eventId: "evt-1" });
  });

  it("captureBatch enforces the batch upper bound", async () => {
    const events = Array.from({ length: MAX_BATCH_EVENTS + 1 }, () => ({
      event: "x",
      distinctId: "u",
    }));
    await expect(
      captureBatchImpl(fakeCtx(), { events }, fakeDeps()),
    ).rejects.toThrow(/events/);
  });

  it("captureBatch rejects an empty batch", async () => {
    await expect(
      captureBatchImpl(fakeCtx(), { events: [] }, fakeDeps()),
    ).rejects.toThrow(/events/);
  });

  it("captureBatch delegates once and counts events", async () => {
    const captureBatch = vi.fn(async () => undefined);
    const result = await captureBatchImpl(
      fakeCtx(),
      { events: [{ event: "a", distinctId: "u" }, { event: "b", distinctId: "u" }] },
      fakeDeps({ captureBatch }),
    );
    expect(result).toEqual({ accepted: true, eventCount: 2 });
    expect(captureBatch).toHaveBeenCalledTimes(1);
  });

  it("identify delegates once and acknowledges", async () => {
    const identify = vi.fn(async () => undefined);
    const result = await identifyImpl(
      fakeCtx(),
      { distinctId: "u", properties: { plan: "pro" }, eventId: "evt-2" },
      fakeDeps({ identify }),
    );
    expect(result).toEqual({ accepted: true, eventCount: 1 });
    expect(identify).toHaveBeenCalledTimes(1);
    expect(identify.mock.calls[0]![0]).toMatchObject({ eventId: "evt-2" });
  });

  it("groupIdentify delegates once and acknowledges", async () => {
    const groupIdentify = vi.fn(async () => undefined);
    const result = await groupIdentifyImpl(
      fakeCtx(),
      { groupType: "company", groupKey: "acme", properties: { seats: 10 } },
      fakeDeps({ groupIdentify }),
    );
    expect(result).toEqual({ accepted: true, eventCount: 1 });
    expect(groupIdentify).toHaveBeenCalledTimes(1);
  });
});

describe("flag tasks", () => {
  it("evaluateFlags returns the mapped DTO list", async () => {
    const evaluateFlags = vi.fn(async () => ({
      flags: [
        { key: "beta", enabled: true, variant: "control", reason: "matched" },
      ],
    }));
    const result = await evaluateFlagsImpl(
      fakeCtx(),
      { distinctId: "u" },
      fakeDeps({ evaluateFlags }),
    );
    expect(result.flags[0]).toEqual({
      key: "beta",
      enabled: true,
      variant: "control",
      reason: "matched",
    });
    expect(evaluateFlags).toHaveBeenCalledTimes(1);
  });

  it("createFeatureFlag delegates once", async () => {
    const createFeatureFlag = vi.fn(async () => flag);
    const result = await createFeatureFlagImpl(
      fakeCtx(),
      { key: "beta", name: "Beta", rolloutPercentage: 50 },
      fakeDeps({ createFeatureFlag }),
    );
    expect(result).toEqual(flag);
    expect(createFeatureFlag).toHaveBeenCalledTimes(1);
  });

  it("createFeatureFlag rejects an out-of-range rollout", async () => {
    await expect(
      createFeatureFlagImpl(
        fakeCtx(),
        { key: "beta", name: "Beta", rolloutPercentage: 150 },
        fakeDeps(),
      ),
    ).rejects.toThrow(/rolloutPercentage/);
  });

  it("updateFeatureFlag rejects an empty patch", async () => {
    await expect(
      updateFeatureFlagImpl(fakeCtx(), { flagId: 7 }, fakeDeps()),
    ).rejects.toThrow(/at least one/);
  });

  it("updateFeatureFlag applies absolute values", async () => {
    const updateFeatureFlag = vi.fn(async () => ({ ...flag, active: false }));
    const result = await updateFeatureFlagImpl(
      fakeCtx(),
      { flagId: 7, active: false },
      fakeDeps({ updateFeatureFlag }),
    );
    expect(result.active).toBe(false);
    expect(updateFeatureFlag).toHaveBeenCalledWith({ flagId: 7, active: false });
  });

  it("updateFeatureFlag rejects an out-of-range rollout", async () => {
    await expect(
      updateFeatureFlagImpl(
        fakeCtx(),
        { flagId: 7, rolloutPercentage: -1 },
        fakeDeps(),
      ),
    ).rejects.toThrow(/rolloutPercentage/);
  });
});

describe("query lifecycle", () => {
  it("runQuery requires a nonempty clientQueryId", async () => {
    await expect(
      runQueryImpl(
        fakeCtx(),
        { query: { kind: "HogQLQuery" }, clientQueryId: "  " },
        fakeDeps(),
      ),
    ).rejects.toThrow(/clientQueryId/);
  });

  it("runQuery forces async execution at the port and returns queryId", async () => {
    const runQuery = vi.fn(async () => ({
      queryId: "server-q",
      complete: false,
      error: false,
      errorMessage: null,
    }));
    const result = await runQueryImpl(
      fakeCtx(),
      { query: { kind: "HogQLQuery" }, clientQueryId: "c-1" },
      fakeDeps({ runQuery }),
    );
    expect(result.queryId).toBe("server-q");
    expect(runQuery).toHaveBeenCalledTimes(1);
  });

  it("awaitQuery throws while the query is incomplete", async () => {
    const getQuery = vi.fn(async () => ({
      queryId: "q-1",
      complete: false,
      error: false,
      errorMessage: null,
    }));
    await expect(
      awaitQueryImpl(fakeCtx(), { queryId: "q-1" }, fakeDeps({ getQuery })),
    ).rejects.toThrow(/still running/);
  });

  it("awaitQuery throws a distinct terminal error on vendor failure", async () => {
    const getQuery = vi.fn(async () => ({
      queryId: "q-1",
      complete: false,
      error: true,
      errorMessage: "bad HogQL",
    }));
    await expect(
      awaitQueryImpl(fakeCtx(), { queryId: "q-1" }, fakeDeps({ getQuery })),
    ).rejects.toThrow(/failed: bad HogQL/);
  });

  it("rejects an oversized completed query instead of crossing the task boundary", async () => {
    const getQuery = vi.fn(async () => ({
      queryId: "q-1",
      complete: true,
      error: false,
      errorMessage: null,
      results: "x".repeat(101),
      byteCount: 103,
    }));
    await expect(
      awaitQueryImpl(
        fakeCtx(),
        { queryId: "q-1", maxResultBytes: 100 },
        fakeDeps({ getQuery }),
      ),
    ).rejects.toThrow(/exceeds maxResultBytes/);
  });

  it("awaitQuery returns bounded results when complete", async () => {
    const result = await awaitQueryImpl(fakeCtx(), { queryId: "q-1" }, fakeDeps());
    expect(result.complete).toBe(true);
    expect(result.results).toEqual([{ count: 1 }]);
    expect(result.byteCount).toBe(12);
  });
});

describe("export lifecycle", () => {
  it("createExport enforces exactly one source", async () => {
    await expect(
      createExportImpl(fakeCtx(), { exportFormat: "csv" }, fakeDeps()),
    ).rejects.toThrow(/exactly one/);
    await expect(
      createExportImpl(
        fakeCtx(),
        { exportFormat: "csv", insightId: 1, dashboardId: 2 },
        fakeDeps(),
      ),
    ).rejects.toThrow(/exactly one/);
  });

  it("createExport delegates once with a single source", async () => {
    const createExport = vi.fn(async () => ({
      exportId: "e-9",
      status: "pending" as const,
    }));
    const result = await createExportImpl(
      fakeCtx(),
      { exportFormat: "csv", insightId: 42 },
      fakeDeps({ createExport }),
    );
    expect(result.exportId).toBe("e-9");
    expect(createExport).toHaveBeenCalledTimes(1);
  });

  it("awaitExport throws while pending or running", async () => {
    const getExport = vi.fn(async () => ({
      exportId: "e-1",
      status: "running" as const,
    }));
    await expect(
      awaitExportImpl(fakeCtx(), { exportId: "e-1" }, fakeDeps({ getExport })),
    ).rejects.toThrow(/still running/);
  });

  it("awaitExport fails distinctly", async () => {
    const getExport = vi.fn(async () => ({
      exportId: "e-1",
      status: "failed" as const,
    }));
    await expect(
      awaitExportImpl(fakeCtx(), { exportId: "e-1" }, fakeDeps({ getExport })),
    ).rejects.toThrow(/failed/);
  });

  it("awaitExport returns only a download URL when complete", async () => {
    const result = await awaitExportImpl(fakeCtx(), { exportId: "e-1" }, fakeDeps());
    expect(result).toEqual({
      exportId: "e-1",
      status: "completed",
      downloadUrl: "https://us.posthog.com/download/e-1",
    });
  });
});

describe("annotation task", () => {
  it("createAnnotation delegates once", async () => {
    const createAnnotation = vi.fn(async () => ({
      id: 3,
      content: "deploy v2",
      dateMarker: "2026-07-13T00:00:00Z",
      scope: "project",
    }));
    const result = await createAnnotationImpl(
      fakeCtx(),
      { content: "deploy v2" },
      fakeDeps({ createAnnotation }),
    );
    expect(result.id).toBe(3);
    expect(createAnnotation).toHaveBeenCalledTimes(1);
  });
});
