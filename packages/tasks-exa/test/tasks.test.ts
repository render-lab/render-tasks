import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { searchImpl } from "../src/search.js";
import { getContentsImpl } from "../src/getContents.js";
import { answerImpl } from "../src/answer.js";
import { startAgentImpl } from "../src/startAgent.js";
import { awaitAgentImpl } from "../src/awaitAgent.js";
import { cancelAgentImpl } from "../src/cancelAgent.js";
import { createWebsetImpl } from "../src/createWebset.js";
import { awaitWebsetImpl } from "../src/awaitWebset.js";
import { cancelWebsetImpl } from "../src/cancelWebset.js";
import { listWebsetItemsImpl } from "../src/listWebsetItems.js";
import { createWebsetMonitorImpl } from "../src/createWebsetMonitor.js";
import { deleteWebsetImpl } from "../src/deleteWebset.js";
import type { ExaDeps, ExaPort } from "../src/client.js";
import type { AgentResult, WebsetDTO } from "../src/types.js";

const agentResult: AgentResult = {
  runId: "run_1",
  status: "completed",
  text: "done",
  structured: null,
  grounding: [],
  costDollars: 0.5,
};

const websetDTO = (overrides: Partial<WebsetDTO> = {}): WebsetDTO => ({
  id: "ws_1",
  externalId: "ext-1",
  status: "idle",
  title: null,
  dashboardUrl: null,
  createdAt: "2026-07-13T00:00:00Z",
  updatedAt: "2026-07-13T00:00:00Z",
  ...overrides,
});

/** Full ExaPort with vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<ExaPort> = {}): ExaPort {
  return {
    search: vi.fn(async () => ({
      requestId: "req_1",
      searchType: "auto",
      results: [],
      costDollars: null,
    })),
    getContents: vi.fn(async () => ({
      requestId: "req_c",
      results: [],
      statuses: [],
      costDollars: null,
    })),
    answer: vi.fn(async () => ({
      requestId: "req_a",
      answer: "hi",
      citations: [],
      costDollars: null,
    })),
    startAgent: vi.fn(async () => ({ runId: "run_1", status: "queued" as const })),
    getAgent: vi.fn(async () => agentResult),
    cancelAgent: vi.fn(async (runId) => ({ runId, status: "cancelled" as const })),
    createWebset: vi.fn(async () => websetDTO()),
    getWebset: vi.fn(async () => websetDTO()),
    cancelWebset: vi.fn(async (websetId) => ({ websetId, status: "idle" as const })),
    listWebsetItems: vi.fn(async () => ({ items: [], nextCursor: null, hasMore: false })),
    createWebsetMonitor: vi.fn(async (input) => ({
      id: "mon_1",
      websetId: input.websetId,
      status: "enabled" as const,
      cron: input.cron,
      timezone: input.timezone ?? "Etc/UTC",
      nextRunAt: null,
    })),
    deleteWebset: vi.fn(async (websetId) => ({ websetId, deleted: true as const })),
    ...overrides,
  };
}

const depsWith = (overrides: Partial<ExaPort> = {}): ExaDeps => ({
  exa: stubPort(overrides),
});

describe("read tasks delegate to the port", () => {
  it("searchImpl forwards the query, result count, and content limit", async () => {
    const search = vi.fn(async () => ({
      requestId: "req_1",
      searchType: "auto",
      results: [],
      costDollars: null,
    }));
    const deps = depsWith({ search });
    const input = { query: "durable workflows", numResults: 10, maxContentChars: 200_000 };
    const result = await searchImpl(fakeCtx(), input, deps);
    expect(search).toHaveBeenCalledWith(input);
    expect(result.requestId).toBe("req_1");
  });

  it("getContentsImpl forwards the URLs and content limit", async () => {
    const getContents = vi.fn(async () => ({
      requestId: "req_c",
      results: [],
      statuses: [],
      costDollars: null,
    }));
    const deps = depsWith({ getContents });
    const input = {
      urls: ["https://a.com", "https://b.com"],
      text: true,
      maxContentChars: 200_000,
    };
    await getContentsImpl(fakeCtx(), input, deps);
    expect(getContents).toHaveBeenCalledWith(input);
  });

  it("answerImpl forwards the query and content limit", async () => {
    const answer = vi.fn(async () => ({
      requestId: "req_a",
      answer: "hi",
      citations: [],
      costDollars: null,
    }));
    const deps = depsWith({ answer });
    const input = { query: "q", includeCitationText: true, maxContentChars: 200_000 };
    await answerImpl(fakeCtx(), input, deps);
    expect(answer).toHaveBeenCalledWith(input);
  });
});

describe("agent lifecycle", () => {
  it("startAgentImpl delegates once and returns a run ID", async () => {
    const startAgent = vi.fn(async () => ({ runId: "run_1", status: "queued" as const }));
    const deps = depsWith({ startAgent });
    const input = { query: "research", effort: "high" as const };
    const ref = await startAgentImpl(fakeCtx(), input, deps);
    expect(startAgent).toHaveBeenCalledTimes(1);
    expect(startAgent).toHaveBeenCalledWith(input);
    expect(ref.runId).toBe("run_1");
  });

  it("awaitAgentImpl throws while queued or running", async () => {
    for (const status of ["queued", "running"] as const) {
      const deps = depsWith({
        getAgent: vi.fn(async (runId) => ({ runId, status })),
      });
      await expect(
        awaitAgentImpl(fakeCtx(), { runId: "run_1", maxOutputBytes: 1_000_000 }, deps),
      ).rejects.toThrow(`Exa agent run_1 is still ${status}.`);
    }
  });

  it("awaitAgentImpl returns only the completed result", async () => {
    const deps = depsWith({ getAgent: vi.fn(async () => agentResult) });
    const result = await awaitAgentImpl(fakeCtx(), { runId: "run_1", maxOutputBytes: 1_000_000 }, deps);
    expect(result).toEqual(agentResult);
  });

  it("awaitAgentImpl throws the vendor error for failed and cancelled", async () => {
    for (const status of ["failed", "cancelled"] as const) {
      const deps = depsWith({
        getAgent: vi.fn(async (runId) => ({ runId, status, error: `boom ${status}` })),
      });
      await expect(
        awaitAgentImpl(fakeCtx(), { runId: "run_1", maxOutputBytes: 1_000_000 }, deps),
      ).rejects.toThrow(`boom ${status}`);
    }
  });

  it("awaitAgentImpl forwards maxOutputBytes to getAgent", async () => {
    const getAgent = vi.fn(async () => agentResult);
    const deps = depsWith({ getAgent });
    await awaitAgentImpl(fakeCtx(), { runId: "run_1", maxOutputBytes: 42 }, deps);
    expect(getAgent).toHaveBeenCalledWith("run_1", 42);
  });

  it("cancelAgentImpl delegates once and normalizes its result", async () => {
    const cancelAgent = vi.fn(async (runId: string) => ({
      runId,
      status: "cancelled" as const,
    }));
    const deps = depsWith({ cancelAgent });
    const result = await cancelAgentImpl(fakeCtx(), { runId: "run_x" }, deps);
    expect(cancelAgent).toHaveBeenCalledTimes(1);
    expect(cancelAgent).toHaveBeenCalledWith("run_x");
    expect(result).toEqual({ runId: "run_x", status: "cancelled" });
  });
});

describe("Webset lifecycle", () => {
  it("createWebsetImpl rejects a blank externalId before calling the port", async () => {
    const createWebset = vi.fn(async () => websetDTO());
    const deps = depsWith({ createWebset });
    await expect(
      createWebsetImpl(fakeCtx(), { externalId: "  ", query: "q", count: 10 }, deps),
    ).rejects.toThrow(/externalId/);
    expect(createWebset).not.toHaveBeenCalled();
  });

  it("createWebsetImpl forwards externalId, query, criteria, enrichments, and metadata", async () => {
    const createWebset = vi.fn(async () => websetDTO());
    const deps = depsWith({ createWebset });
    const input = {
      externalId: "ext-1",
      query: "q",
      count: 10,
      criteria: [{ description: "is a SaaS company" }],
      enrichments: [{ description: "headcount", format: "number" as const }],
      metadata: { run: "1" },
    };
    await createWebsetImpl(fakeCtx(), input, deps);
    expect(createWebset).toHaveBeenCalledWith(input);
  });

  it("awaitWebsetImpl returns the idle Webset", async () => {
    const deps = depsWith({ getWebset: vi.fn(async () => websetDTO({ status: "idle" })) });
    const result = await awaitWebsetImpl(fakeCtx(), { websetId: "ws_1" }, deps);
    expect(result.status).toBe("idle");
  });

  it("awaitWebsetImpl throws for pending, running, and paused", async () => {
    for (const status of ["pending", "running", "paused"] as const) {
      const deps = depsWith({ getWebset: vi.fn(async () => websetDTO({ status })) });
      await expect(awaitWebsetImpl(fakeCtx(), { websetId: "ws_1" }, deps)).rejects.toThrow(
        `Exa Webset ws_1 is ${status}.`,
      );
    }
  });

  it("cancelWebsetImpl delegates once", async () => {
    const cancelWebset = vi.fn(async (websetId: string) => ({
      websetId,
      status: "idle" as const,
    }));
    const deps = depsWith({ cancelWebset });
    const result = await cancelWebsetImpl(fakeCtx(), { websetId: "ws_1" }, deps);
    expect(cancelWebset).toHaveBeenCalledWith("ws_1");
    expect(result).toEqual({ websetId: "ws_1", status: "idle" });
  });

  it("deleteWebsetImpl delegates and returns deleted: true", async () => {
    const deleteWebset = vi.fn(async (websetId: string) => ({
      websetId,
      deleted: true as const,
    }));
    const deps = depsWith({ deleteWebset });
    const result = await deleteWebsetImpl(fakeCtx(), { websetId: "ws_1" }, deps);
    expect(deleteWebset).toHaveBeenCalledWith("ws_1");
    expect(result).toEqual({ websetId: "ws_1", deleted: true });
  });
});

describe("Webset items and monitor", () => {
  it("listWebsetItemsImpl forwards cursor, limit, and byte limit", async () => {
    const listWebsetItems = vi.fn(async () => ({
      items: [],
      nextCursor: "cursor_next",
      hasMore: true,
    }));
    const deps = depsWith({ listWebsetItems });
    const input = {
      websetId: "ws_1",
      cursor: "cursor_prev",
      limit: 20,
      maxOutputBytes: 1_000_000,
    };
    const page = await listWebsetItemsImpl(fakeCtx(), input, deps);
    expect(listWebsetItems).toHaveBeenCalledWith(input);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBe("cursor_next");
  });

  it("createWebsetMonitorImpl defaults timezone and behavior before delegating", async () => {
    const createWebsetMonitor = vi.fn(async (input) => ({
      id: "mon_1",
      websetId: input.websetId,
      status: "enabled" as const,
      cron: input.cron,
      timezone: input.timezone ?? "Etc/UTC",
      nextRunAt: null,
    }));
    const deps = depsWith({ createWebsetMonitor });
    await createWebsetMonitorImpl(
      fakeCtx(),
      { websetId: "ws_1", cron: "0 9 * * 1", query: "q", count: 10 },
      deps,
    );
    expect(createWebsetMonitor).toHaveBeenCalledWith({
      websetId: "ws_1",
      cron: "0 9 * * 1",
      query: "q",
      count: 10,
      timezone: "Etc/UTC",
      behavior: "append",
    });
  });

  it("createWebsetMonitorImpl forwards a five-field cron and preserves caller overrides", async () => {
    const createWebsetMonitor = vi.fn(async (input) => ({
      id: "mon_1",
      websetId: input.websetId,
      status: "enabled" as const,
      cron: input.cron,
      timezone: input.timezone ?? "Etc/UTC",
      nextRunAt: null,
    }));
    const deps = depsWith({ createWebsetMonitor });
    await createWebsetMonitorImpl(
      fakeCtx(),
      {
        websetId: "ws_1",
        cron: "*/15 * * * *",
        timezone: "America/New_York",
        query: "q",
        count: 5,
        behavior: "override",
      },
      deps,
    );
    expect(createWebsetMonitor).toHaveBeenCalledWith(
      expect.objectContaining({
        cron: "*/15 * * * *",
        timezone: "America/New_York",
        behavior: "override",
      }),
    );
  });

  it("createWebsetMonitorImpl rejects a non-five-field cron before calling the port", async () => {
    const createWebsetMonitor = vi.fn(async () => ({
      id: "mon_1",
      websetId: "ws_1",
      status: "enabled" as const,
      cron: "bad",
      timezone: "Etc/UTC",
      nextRunAt: null,
    }));
    const deps = depsWith({ createWebsetMonitor });
    await expect(
      createWebsetMonitorImpl(
        fakeCtx(),
        { websetId: "ws_1", cron: "0 9 * *", query: "q", count: 10 },
        deps,
      ),
    ).rejects.toThrow(/five-field/);
    expect(createWebsetMonitor).not.toHaveBeenCalled();
  });
});
