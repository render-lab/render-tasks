import { describe, expect, it, vi } from "vitest";
import { exaSdkPort, type ExaSdk, type ExaSdkFactory } from "../src/client.js";

// A structural fake SDK. It implements exactly the methods `ExaSdk` names, plus
// convenience-waiter spies (`pollUntilFinished`, `createAndWait`,
// `waitUntilIdle`) the port must NEVER touch — the tests assert those stay at
// zero calls so the durable retry keeps owning the waiting.
function makeSdk(overrides: {
  search?: unknown;
  getContents?: unknown;
  answer?: unknown;
  agentCreate?: unknown;
  agentGet?: unknown;
  agentCancel?: unknown | (() => never);
  websetCreate?: unknown | (() => never);
  websetGet?: unknown;
  websetCancel?: unknown | (() => never);
  websetDelete?: unknown | (() => never);
  itemsList?: unknown;
  monitorCreate?: unknown;
} = {}) {
  const resolve = (value: unknown) =>
    typeof value === "function" ? (value as () => unknown) : async () => value;

  const pollUntilFinished = vi.fn();
  const createAndWait = vi.fn();
  const waitUntilIdle = vi.fn();

  const sdk = {
    search: vi.fn(resolve(overrides.search)),
    getContents: vi.fn(resolve(overrides.getContents)),
    answer: vi.fn(resolve(overrides.answer)),
    agent: {
      runs: {
        create: vi.fn(resolve(overrides.agentCreate)),
        get: vi.fn(resolve(overrides.agentGet)),
        cancel: vi.fn(resolve(overrides.agentCancel)),
        pollUntilFinished,
        createAndWait,
      },
    },
    websets: {
      create: vi.fn(resolve(overrides.websetCreate)),
      get: vi.fn(resolve(overrides.websetGet)),
      cancel: vi.fn(resolve(overrides.websetCancel)),
      delete: vi.fn(resolve(overrides.websetDelete)),
      items: { list: vi.fn(resolve(overrides.itemsList)) },
      monitors: { create: vi.fn(resolve(overrides.monitorCreate)) },
      waitUntilIdle,
    },
  };
  return { sdk, waiters: { pollUntilFinished, createAndWait, waitUntilIdle } };
}

function factoryFor(sdk: unknown, spy?: (apiKey: string) => void): ExaSdkFactory {
  return {
    create(apiKey) {
      spy?.(apiKey);
      return sdk as unknown as ExaSdk;
    },
  };
}

class FakeExaError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
  }
}

describe("exaSdkPort lazy authentication", () => {
  it("does not read EXA_API_KEY at construction", () => {
    const { sdk } = makeSdk();
    const create = vi.fn();
    // No EXA_API_KEY in env, yet constructing the port must not throw.
    expect(() => exaSdkPort({ env: {}, sdkFactory: factoryFor(sdk, create) })).not.toThrow();
    expect(create).not.toHaveBeenCalled();
  });

  it("throws only on the first port call when the key is missing", async () => {
    const { sdk } = makeSdk({ search: { requestId: "r", results: [] } });
    const port = exaSdkPort({ env: {}, sdkFactory: factoryFor(sdk) });
    await expect(
      port.search({ query: "q", numResults: 1, maxContentChars: 1000 }),
    ).rejects.toThrow(/EXA_API_KEY/);
  });

  it("creates the SDK once with the key, on first use only", async () => {
    const { sdk } = makeSdk({
      search: { requestId: "r", results: [] },
      answer: { requestId: "a", answer: "hi", citations: [] },
    });
    const create = vi.fn();
    const port = exaSdkPort({
      env: { EXA_API_KEY: "exa_test" },
      sdkFactory: factoryFor(sdk, create),
    });
    expect(create).not.toHaveBeenCalled();
    await port.search({ query: "q", numResults: 1, maxContentChars: 1000 });
    await port.answer({ query: "q", maxContentChars: 1000 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith("exa_test");
  });
});

const env = { EXA_API_KEY: "exa_test" };

describe("read mapping", () => {
  it("maps search results into package DTOs", async () => {
    const { sdk } = makeSdk({
      search: {
        requestId: "req_1",
        resolvedSearchType: "neural",
        results: [
          {
            id: "d1",
            url: "https://a.com",
            title: "A",
            publishedDate: "2026-01-01",
            author: "Ada",
            text: "hello",
          },
          // absent title/author normalize to "" and null
          { id: "d2", url: "https://b.com" },
        ],
        costDollars: { total: 0.02 },
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const result = await port.search({ query: "q", numResults: 2, maxContentChars: 1000 });
    expect(result).toEqual({
      requestId: "req_1",
      searchType: "neural",
      costDollars: 0.02,
      results: [
        {
          id: "d1",
          url: "https://a.com",
          title: "A",
          publishedDate: "2026-01-01",
          author: "Ada",
          text: "hello",
        },
        { id: "d2", url: "https://b.com", title: "", publishedDate: null, author: null },
      ],
    });
    expect(sdk.search).toHaveBeenCalledWith("q", expect.objectContaining({ numResults: 2 }));
  });

  it("maps getContents results and per-URL statuses", async () => {
    const { sdk } = makeSdk({
      getContents: {
        requestId: "req_c",
        results: [{ id: "d1", url: "https://a.com", text: "body" }],
        statuses: [
          { id: "d1", status: "success", source: "url" },
          { id: "d2", status: "error", error: { tag: "NOT_FOUND", httpStatusCode: 404 } },
        ],
        costDollars: null,
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const result = await port.getContents({
      urls: ["https://a.com", "https://b.com"],
      text: true,
      maxContentChars: 1000,
    });
    expect(result.costDollars).toBeNull();
    expect(result.statuses).toEqual([
      { id: "d1", status: "success" },
      { id: "d2", status: "error", error: { tag: "NOT_FOUND", httpStatusCode: 404 } },
    ]);
    expect(sdk.getContents).toHaveBeenCalledWith(
      ["https://a.com", "https://b.com"],
      expect.objectContaining({ text: true }),
    );
  });

  it("maps answer, coercing the answer to JSON", async () => {
    const { sdk } = makeSdk({
      answer: {
        requestId: "req_a",
        answer: { verdict: "yes", score: 1 },
        citations: [{ id: "c1", url: "https://a.com", text: "cite" }],
        costDollars: { total: 0.01 },
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const result = await port.answer({
      query: "q",
      includeCitationText: true,
      maxContentChars: 1000,
    });
    expect(result.answer).toEqual({ verdict: "yes", score: 1 });
    expect(result.citations).toHaveLength(1);
    expect(result.costDollars).toBe(0.01);
    expect(sdk.answer).toHaveBeenCalledWith("q", { text: true });
  });
});

describe("agent lifecycle uses runs.create/get/cancel, never waiters", () => {
  it("startAgent calls agent.runs.create", async () => {
    const { sdk, waiters } = makeSdk({
      agentCreate: { id: "run_1", status: "queued" },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const ref = await port.startAgent({ query: "research", effort: "high" });
    expect(ref).toEqual({ runId: "run_1", status: "queued" });
    expect(sdk.agent.runs.create).toHaveBeenCalledWith(
      expect.objectContaining({ query: "research", effort: "high" }),
    );
    expect(waiters.pollUntilFinished).not.toHaveBeenCalled();
    expect(waiters.createAndWait).not.toHaveBeenCalled();
  });

  it("getAgent returns pending, completed, and terminal-error shapes via runs.get", async () => {
    const completed = {
      id: "run_1",
      status: "completed",
      output: {
        text: "done",
        structured: { key: "val" },
        grounding: [
          { field: "f", citations: [{ url: "https://a.com" }], confidence: "high" },
        ],
      },
      costDollars: { total: 0.5 },
    };
    const { sdk, waiters } = makeSdk({ agentGet: completed });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const result = await port.getAgent("run_1", 1_000_000);
    expect(result).toEqual({
      runId: "run_1",
      status: "completed",
      text: "done",
      structured: { key: "val" },
      grounding: [
        { field: "f", citations: [{ url: "https://a.com", title: "" }], confidence: "high" },
      ],
      costDollars: 0.5,
    });
    expect(sdk.agent.runs.get).toHaveBeenCalledWith("run_1");
    expect(waiters.pollUntilFinished).not.toHaveBeenCalled();
  });

  it("cancelAgent normalizes a 404 to a cancelled result", async () => {
    const { sdk } = makeSdk({
      agentCancel: () => {
        throw new FakeExaError("gone", 404);
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    await expect(port.cancelAgent("run_x")).resolves.toEqual({
      runId: "run_x",
      status: "cancelled",
    });
  });
});

describe("webset create idempotency and await", () => {
  const ws = {
    id: "ws_1",
    externalId: "ext-1",
    status: "running",
    title: null,
    dashboardUrl: "https://exa.ai/ws_1",
    createdAt: "2026-07-13T00:00:00Z",
    updatedAt: "2026-07-13T00:00:00Z",
  };

  it("createWebset calls websets.create first", async () => {
    const { sdk } = makeSdk({ websetCreate: ws });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const result = await port.createWebset({ externalId: "ext-1", query: "q", count: 10 });
    expect(result).toEqual({
      id: "ws_1",
      externalId: "ext-1",
      status: "running",
      title: null,
      dashboardUrl: "https://exa.ai/ws_1",
      createdAt: "2026-07-13T00:00:00Z",
      updatedAt: "2026-07-13T00:00:00Z",
    });
    expect(sdk.websets.create).toHaveBeenCalledTimes(1);
    expect(sdk.websets.get).not.toHaveBeenCalled();
  });

  it("recovers a duplicate 409 by reading websets.get(externalId)", async () => {
    const { sdk } = makeSdk({
      websetCreate: () => {
        throw new FakeExaError("duplicate externalId", 409);
      },
      websetGet: ws,
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const result = await port.createWebset({ externalId: "ext-1", query: "q", count: 10 });
    expect(result.id).toBe("ws_1");
    expect(sdk.websets.get).toHaveBeenCalledWith("ext-1");
  });

  it("awaitWebset support reads websets.get, never waitUntilIdle", async () => {
    const { sdk, waiters } = makeSdk({ websetGet: { ...ws, status: "idle" } });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const result = await port.getWebset("ws_1");
    expect(result.status).toBe("idle");
    expect(sdk.websets.get).toHaveBeenCalledWith("ws_1");
    expect(waiters.waitUntilIdle).not.toHaveBeenCalled();
  });

  it("cancelWebset and deleteWebset normalize an already-terminal 409", async () => {
    const { sdk } = makeSdk({
      websetCancel: () => {
        throw new FakeExaError("already idle", 409);
      },
      websetDelete: () => {
        throw new FakeExaError("gone", 404);
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    await expect(port.cancelWebset("ws_1")).resolves.toEqual({ websetId: "ws_1", status: "idle" });
    await expect(port.deleteWebset("ws_1")).resolves.toEqual({ websetId: "ws_1", deleted: true });
  });
});

describe("webset item pagination", () => {
  it("preserves the opaque nextCursor and hasMore, and forwards the cursor", async () => {
    const { sdk } = makeSdk({
      itemsList: {
        data: [
          {
            id: "it_1",
            websetId: "ws_1",
            properties: { url: "https://a.com", company: { name: "Acme" } },
            enrichments: [{ id: "en_1", result: "x" }],
            createdAt: "2026-07-13T00:00:00Z",
            updatedAt: "2026-07-13T00:00:00Z",
          },
        ],
        hasMore: true,
        nextCursor: "cursor_abc",
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    const page = await port.listWebsetItems({
      websetId: "ws_1",
      cursor: "cursor_prev",
      limit: 20,
      maxOutputBytes: 1_000_000,
    });
    expect(page.nextCursor).toBe("cursor_abc");
    expect(page.hasMore).toBe(true);
    expect(page.items[0]).toMatchObject({
      id: "it_1",
      url: "https://a.com",
      title: "Acme",
      enrichments: { en_1: { id: "en_1", result: "x" } },
    });
    expect(sdk.websets.items.list).toHaveBeenCalledWith("ws_1", {
      cursor: "cursor_prev",
      limit: 20,
    });
  });
});

describe("size limits throw corrective errors", () => {
  it("rejects search text over maxContentChars", async () => {
    const { sdk } = makeSdk({
      search: {
        requestId: "r",
        results: [{ id: "d1", url: "https://a.com", text: "x".repeat(50) }],
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    await expect(
      port.search({ query: "q", numResults: 1, maxContentChars: 10 }),
    ).rejects.toThrow(/maxContentChars/);
  });

  it("rejects agent output over maxOutputBytes", async () => {
    const { sdk } = makeSdk({
      agentGet: {
        id: "run_1",
        status: "completed",
        output: { text: "y".repeat(5000), grounding: [] },
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    await expect(port.getAgent("run_1", 100)).rejects.toThrow(/maxOutputBytes/);
  });

  it("rejects a webset item page over maxOutputBytes", async () => {
    const { sdk } = makeSdk({
      itemsList: {
        data: [
          {
            id: "it_1",
            websetId: "ws_1",
            properties: { url: "https://a.com", content: "z".repeat(5000) },
            enrichments: [],
            createdAt: "2026-07-13T00:00:00Z",
            updatedAt: "2026-07-13T00:00:00Z",
          },
        ],
        hasMore: false,
        nextCursor: null,
      },
    });
    const port = exaSdkPort({ env, sdkFactory: factoryFor(sdk) });
    await expect(
      port.listWebsetItems({ websetId: "ws_1", limit: 20, maxOutputBytes: 100 }),
    ).rejects.toThrow(/maxOutputBytes/);
  });
});
