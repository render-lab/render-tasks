import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  firecrawlAdapter,
  verifyFirecrawlSignature,
} from "../src/webhooks/index.js";

function sign(secret: string, body: string): string {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifyFirecrawlSignature", () => {
  const secret = "fc_secret";
  const body = '{"id":"crawl_1","type":"crawl.completed"}';

  it("accepts a valid signature over the exact raw body", () => {
    expect(verifyFirecrawlSignature(secret, body, sign(secret, body))).toBe(true);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifyFirecrawlSignature(secret, body, sign("other", body))).toBe(false);
  });
  it("rejects a malformed algorithm prefix", () => {
    const hex = createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyFirecrawlSignature(secret, body, "sha1=" + hex)).toBe(false);
  });
  it("rejects malformed hex (unequal length) without throwing", () => {
    expect(verifyFirecrawlSignature(secret, body, "sha256=abc")).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifyFirecrawlSignature(secret, body, undefined)).toBe(false);
  });
  it("rejects a tampered body", () => {
    expect(verifyFirecrawlSignature(secret, body, sign(secret, body + "x"))).toBe(false);
  });
});

describe("firecrawlAdapter", () => {
  const secret = "fc_secret";
  const body = '{"id":"crawl_1","type":"crawl.completed"}';

  afterEach(() => {
    delete process.env.FIRECRAWL_WEBHOOK_SECRET;
  });

  it("verifies against the X-Firecrawl-Signature header with an explicit secret", () => {
    const adapter = firecrawlAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({ headers: { "x-firecrawl-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("reads FIRECRAWL_WEBHOOK_SECRET only when verify() runs", () => {
    const adapter = firecrawlAdapter({ onEvent: () => null });
    // No secret set yet: verify fails closed.
    expect(
      adapter.verify({ headers: { "x-firecrawl-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(false);
    // Set it, and the same adapter now verifies — the env read is lazy per call.
    process.env.FIRECRAWL_WEBHOOK_SECRET = secret;
    expect(
      adapter.verify({ headers: { "x-firecrawl-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
  });

  it("maps crawl, batch scrape, and extraction payloads to onEvent", () => {
    const adapter = firecrawlAdapter({
      secret,
      onEvent: ({ family, event, payload }) => ({
        task: "research.handle",
        args: [{ family, event, id: payload.id }],
      }),
    });
    expect(adapter.map({ headers: {}, body: { id: "crawl_1", type: "crawl.completed" } })).toEqual({
      task: "research.handle",
      args: [{ family: "crawl", event: "completed", id: "crawl_1" }],
    });
    expect(adapter.map({ headers: {}, body: { id: "batch_1", type: "batch_scrape.page" } })).toEqual({
      task: "research.handle",
      args: [{ family: "batch_scrape", event: "page", id: "batch_1" }],
    });
    expect(adapter.map({ headers: {}, body: { id: "extract_1", type: "extract.failed" } })).toEqual({
      task: "research.handle",
      args: [{ family: "extract", event: "failed", id: "extract_1" }],
    });
  });

  it("maps an unrecognized family or event to null", () => {
    const adapter = firecrawlAdapter({ secret, onEvent: () => ({ task: "x", args: [] }) });
    expect(adapter.map({ headers: {}, body: { id: "1", type: "unknown.completed" } })).toBeNull();
    expect(adapter.map({ headers: {}, body: { id: "1", type: "crawl.exploded" } })).toBeNull();
    expect(adapter.map({ headers: {}, body: { id: "1", type: "malformed" } })).toBeNull();
    expect(adapter.map({ headers: {}, body: {} })).toBeNull();
  });

  it("drops an ignored event even when the family/event are recognized", () => {
    const adapter = firecrawlAdapter({
      secret,
      onEvent: ({ event }) => (event === "completed" ? { task: "x", args: [] } : null),
    });
    expect(adapter.map({ headers: {}, body: { id: "1", type: "crawl.page" } })).toBeNull();
    expect(adapter.map({ headers: {}, body: { id: "1", type: "crawl.completed" } })).toEqual({
      task: "x",
      args: [],
    });
  });
});
