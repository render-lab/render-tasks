import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  langSmithEngineAdapter,
  verifyLangSmithEngineSignature,
  type LangSmithEngineEvent,
} from "../src/webhooks/index.js";

function sign(secret: string, body: string): string {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

const issueEvent: LangSmithEngineEvent = {
  id: "evt_1",
  type: "issue.created",
  created: 1_700_000_000,
  request_id: "req_1",
  data: {
    object: {
      id: "issue_1",
      name: "High latency",
      description: "p99 spiked",
      severity: 2,
      tenant_id: "t_1",
      tenant_name: "acme",
      session_id: "s_1",
      session_name: "prod",
      url: "https://smith.langchain.com/issues/issue_1",
    },
  },
};

describe("verifyLangSmithEngineSignature", () => {
  const secret = "ls_engine_secret";
  const body = JSON.stringify(issueEvent);

  it("accepts a valid HMAC-SHA256 over the exact raw body", () => {
    expect(verifyLangSmithEngineSignature(secret, body, sign(secret, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyLangSmithEngineSignature(secret, body, sign(secret, body + "x"))).toBe(false);
  });
  it("rejects the wrong secret", () => {
    expect(verifyLangSmithEngineSignature(secret, body, sign("other", body))).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifyLangSmithEngineSignature(secret, body, undefined)).toBe(false);
  });
  it("rejects a wrong algorithm prefix", () => {
    const hex = createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyLangSmithEngineSignature(secret, body, "sha1=" + hex)).toBe(false);
  });
  it("rejects an unequal-length digest without throwing", () => {
    expect(verifyLangSmithEngineSignature(secret, body, "sha256=abc")).toBe(false);
  });
});

describe("langSmithEngineAdapter", () => {
  const secret = "ls_engine_secret";
  const body = JSON.stringify(issueEvent);

  afterEach(() => {
    delete process.env.LANGSMITH_ENGINE_WEBHOOK_SECRET;
  });

  it("verifies against X-LangSmith-Signature with an explicit secret", () => {
    const adapter = langSmithEngineAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({ headers: { "x-langsmith-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("reads LANGSMITH_ENGINE_WEBHOOK_SECRET only when verify() runs", () => {
    const adapter = langSmithEngineAdapter({ onEvent: () => null });
    // No secret set yet: verify fails closed.
    expect(
      adapter.verify({ headers: { "x-langsmith-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(false);
    process.env.LANGSMITH_ENGINE_WEBHOOK_SECRET = secret;
    expect(
      adapter.verify({ headers: { "x-langsmith-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
  });

  it("maps all three documented Engine event types to a dispatch", () => {
    const adapter = langSmithEngineAdapter({
      secret,
      onEvent: (event) => ({ task: "engine.handle", args: [{ id: event.id, type: event.type }] }),
    });
    expect(adapter.map({ headers: {}, body: issueEvent })).toEqual({
      task: "engine.handle",
      args: [{ id: "evt_1", type: "issue.created" }],
    });
    expect(
      adapter.map({
        headers: {},
        body: { id: "evt_2", type: "issue.trace.added", created: 1, request_id: "r", data: {} },
      }),
    ).toEqual({ task: "engine.handle", args: [{ id: "evt_2", type: "issue.trace.added" }] });
    expect(
      adapter.map({
        headers: {},
        body: { id: "evt_3", type: "issue.agent_run.failed", created: 1, request_id: "r", data: {} },
      }),
    ).toEqual({ task: "engine.handle", args: [{ id: "evt_3", type: "issue.agent_run.failed" }] });
  });

  it("passes an unknown event type through to onEvent for caller routing", () => {
    const seen: string[] = [];
    const adapter = langSmithEngineAdapter({
      secret,
      onEvent: (event) => {
        seen.push(event.type);
        return null;
      },
    });
    expect(adapter.map({ headers: {}, body: { id: "x", type: "issue.future_type" } })).toBeNull();
    expect(seen).toEqual(["issue.future_type"]);
  });

  it("drops a body with no event type", () => {
    const adapter = langSmithEngineAdapter({ secret, onEvent: () => ({ task: "x", args: [] }) });
    expect(adapter.map({ headers: {}, body: {} })).toBeNull();
    expect(adapter.map({ headers: {}, body: null })).toBeNull();
  });

  it("lets the caller ignore an event by returning null", () => {
    const adapter = langSmithEngineAdapter({
      secret,
      onEvent: (event) => (event.type === "issue.created" ? { task: "x", args: [] } : null),
    });
    expect(
      adapter.map({ headers: {}, body: { id: "1", type: "issue.agent_run.failed", created: 1, request_id: "r", data: {} } }),
    ).toBeNull();
    expect(adapter.map({ headers: {}, body: issueEvent })).toEqual({ task: "x", args: [] });
  });

  it("imports the webhook subpath without registering tasks", async () => {
    vi.resetModules();
    const task = vi.fn();
    vi.doMock("@renderinc/sdk/workflows", () => ({ task }));
    await import("../src/webhooks/index.js");
    expect(task).not.toHaveBeenCalled();
    vi.doUnmock("@renderinc/sdk/workflows");
  });
});
