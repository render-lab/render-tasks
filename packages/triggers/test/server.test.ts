import { describe, expect, it, vi } from "vitest";
import { createDispatchServer } from "../src/server.js";
import type { WorkflowDispatcher } from "../src/dispatch.js";
import type { WebhookAdapter } from "../src/webhooks/types.js";

function fakeDispatcher(over: Partial<WorkflowDispatcher> = {}): WorkflowDispatcher {
  return {
    start: vi.fn(async () => ({ runId: "run-1" })),
    run: vi.fn(async () => ({
      runId: "run-1",
      status: "completed",
      results: ["ok"],
      timedOut: false,
    })),
    ...over,
  };
}

const bearer = { authorization: "Bearer secret" };

describe("createDispatchServer", () => {
  it("GET /healthz -> 200 ok", async () => {
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher: fakeDispatcher() });
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });

  it("rejects a missing or wrong bearer token on /tasks", async () => {
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher: fakeDispatcher() });
    const noAuth = await app.request("/tasks/ping", { method: "POST", body: "{}" });
    expect(noAuth.status).toBe(401);
    const wrong = await app.request("/tasks/ping", {
      method: "POST",
      headers: { authorization: "Bearer nope" },
      body: "{}",
    });
    expect(wrong.status).toBe(401);
  });

  it("dispatches async by default -> 202 {runId}, forwarding the body as one arg", async () => {
    const dispatcher = fakeDispatcher();
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher });
    const res = await app.request("/tasks/triage.runTriage", {
      method: "POST",
      headers: bearer,
      body: JSON.stringify({ repo: "a/b" }),
    });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ runId: "run-1" });
    expect(dispatcher.start).toHaveBeenCalledWith("triage.runTriage", [{ repo: "a/b" }]);
  });

  it("treats a JSON array body as positional args", async () => {
    const dispatcher = fakeDispatcher();
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher });
    await app.request("/tasks/x", { method: "POST", headers: bearer, body: "[1,2]" });
    expect(dispatcher.start).toHaveBeenCalledWith("x", [1, 2]);
  });

  it("?wait=1 returns the result when the run finishes in time", async () => {
    const dispatcher = fakeDispatcher({
      run: vi.fn(async () => ({ runId: "r", status: "completed", results: ["done"], timedOut: false })),
    });
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher });
    const res = await app.request("/tasks/x?wait=1", { method: "POST", headers: bearer, body: "{}" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ runId: "r", status: "completed", results: ["done"] });
  });

  it("?wait=1 falls back to 202 when the run times out", async () => {
    const dispatcher = fakeDispatcher({
      run: vi.fn(async () => ({ runId: "r", status: "running", timedOut: true })),
    });
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher });
    const res = await app.request("/tasks/x?wait=1", { method: "POST", headers: bearer, body: "{}" });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ runId: "r", status: "running" });
  });

  it("returns 400 on invalid JSON", async () => {
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher: fakeDispatcher() });
    const res = await app.request("/tasks/x", { method: "POST", headers: bearer, body: "{not json" });
    expect(res.status).toBe(400);
  });

  it("rejects an oversized body with 413 before dispatching", async () => {
    const dispatcher = fakeDispatcher();
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher, maxBodyBytes: 10 });
    const res = await app.request("/tasks/x", { method: "POST", headers: bearer, body: "x".repeat(50) });
    expect(res.status).toBe(413);
    expect(dispatcher.start).not.toHaveBeenCalled();
  });

  it("returns 502 when dispatch throws", async () => {
    const dispatcher = fakeDispatcher({
      start: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    const app = createDispatchServer({ workflowSlug: "wf", token: "secret", dispatcher });
    const res = await app.request("/tasks/x", { method: "POST", headers: bearer, body: "{}" });
    expect(res.status).toBe(502);
  });

  describe("body cap", () => {
    const capped = () =>
      createDispatchServer({
        workflowSlug: "wf",
        token: "secret",
        dispatcher: fakeDispatcher(),
        maxBodyBytes: 10,
      });

    it("applies the cap to a route the caller mounts on the returned app", async () => {
      const reached = vi.fn();
      const app = capped();
      app.post("/mine", async (c) => {
        reached();
        return c.json({ read: (await c.req.text()).length });
      });

      const big = await app.request("/mine", { method: "POST", body: "x".repeat(50) });
      expect(big.status).toBe(413);
      expect(await big.json()).toEqual({ error: "payload too large" });
      expect(reached).not.toHaveBeenCalled();

      // The small case proves the middleware leaves the body readable downstream.
      const small = await app.request("/mine", { method: "POST", body: "hi" });
      expect(small.status).toBe(200);
      expect(await small.json()).toEqual({ read: 2 });
    });

    it("rejects an oversized body sent without Content-Length", async () => {
      const app = capped();
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("x".repeat(50)));
          controller.close();
        },
      });
      const res = await app.request("/tasks/x", {
        method: "POST",
        headers: bearer,
        body,
        // @ts-expect-error -- undici requires duplex for a streamed request body
        duplex: "half",
      });
      expect(res.status).toBe(413);
    });

    it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
      "refuses to build a server with maxBodyBytes %p",
      (maxBodyBytes) => {
        expect(() => createDispatchServer({ workflowSlug: "wf", maxBodyBytes })).toThrow(
          /maxBodyBytes must be a nonnegative integer/,
        );
      },
    );

    it("allows maxBodyBytes: 0, which rejects every body", async () => {
      const app = createDispatchServer({
        workflowSlug: "wf",
        token: "secret",
        dispatcher: fakeDispatcher(),
        maxBodyBytes: 0,
      });
      expect((await app.request("/tasks/x", { method: "POST", headers: bearer, body: "{}" })).status).toBe(413);
      expect((await app.request("/healthz")).status).toBe(200);
    });

    it("rejects an oversized body before routing, so an unknown path gets 413 not 404", async () => {
      const app = capped();
      const res = await app.request("/nope", { method: "POST", body: "x".repeat(50) });
      expect(res.status).toBe(413);
    });
  });

  describe("webhooks", () => {
    const okAdapter: WebhookAdapter = {
      verify: () => true,
      map: () => ({ task: "triage.runTriage", args: [{ repo: "a/b" }] }),
    };

    it("verified webhook dispatches async -> 202", async () => {
      const dispatcher = fakeDispatcher();
      const app = createDispatchServer({
        workflowSlug: "wf",
        token: "secret",
        dispatcher,
        webhooks: { github: okAdapter },
      });
      const res = await app.request("/webhooks/github", {
        method: "POST",
        body: JSON.stringify({ action: "opened" }),
      });
      expect(res.status).toBe(202);
      expect(dispatcher.start).toHaveBeenCalledWith("triage.runTriage", [{ repo: "a/b" }]);
    });

    it("rejects a bad signature -> 401 without dispatching", async () => {
      const dispatcher = fakeDispatcher();
      const app = createDispatchServer({
        workflowSlug: "wf",
        token: "secret",
        dispatcher,
        webhooks: { github: { verify: () => false, map: () => null } },
      });
      const res = await app.request("/webhooks/github", { method: "POST", body: "{}" });
      expect(res.status).toBe(401);
      expect(dispatcher.start).not.toHaveBeenCalled();
    });

    it("ignored event (map -> null) -> 204, no dispatch", async () => {
      const dispatcher = fakeDispatcher();
      const app = createDispatchServer({
        workflowSlug: "wf",
        token: "secret",
        dispatcher,
        webhooks: { github: { verify: () => true, map: () => null } },
      });
      const res = await app.request("/webhooks/github", { method: "POST", body: "{}" });
      expect(res.status).toBe(204);
      expect(dispatcher.start).not.toHaveBeenCalled();
    });

    it("rejects an oversized webhook body with 413 before verifying or dispatching", async () => {
      const dispatcher = fakeDispatcher();
      const verify = vi.fn(() => true);
      const app = createDispatchServer({
        workflowSlug: "wf",
        token: "secret",
        dispatcher,
        maxBodyBytes: 10,
        webhooks: { github: { verify, map: () => null } },
      });
      const res = await app.request("/webhooks/github", { method: "POST", body: "x".repeat(50) });
      expect(res.status).toBe(413);
      expect(verify).not.toHaveBeenCalled();
      expect(dispatcher.start).not.toHaveBeenCalled();
    });
  });
});
