import { describe, expect, it } from "vitest";
import { strapiAdapter } from "../src/webhooks/index.js";

describe("strapiAdapter", () => {
  const secret = "s3cr3t";

  it("verifies a Bearer authorization header by default", () => {
    const adapter = strapiAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({ headers: { authorization: `Bearer ${secret}` }, rawBody: "{}" }),
    ).toBe(true);
    expect(
      adapter.verify({ headers: { authorization: "Bearer wrong" }, rawBody: "{}" }),
    ).toBe(false);
    expect(adapter.verify({ headers: {}, rawBody: "{}" })).toBe(false);
  });

  it("supports a custom header without a Bearer prefix", () => {
    const adapter = strapiAdapter({
      secret,
      header: "x-webhook-secret",
      onEvent: () => null,
    });
    expect(
      adapter.verify({ headers: { "x-webhook-secret": secret }, rawBody: "{}" }),
    ).toBe(true);
    expect(
      adapter.verify({ headers: { "x-webhook-secret": "nope" }, rawBody: "{}" }),
    ).toBe(false);
  });

  it("returns false when no secret is configured", () => {
    const adapter = strapiAdapter({ onEvent: () => null });
    const prev = process.env.STRAPI_WEBHOOK_SECRET;
    delete process.env.STRAPI_WEBHOOK_SECRET;
    try {
      expect(
        adapter.verify({ headers: { authorization: `Bearer ${secret}` }, rawBody: "{}" }),
      ).toBe(false);
    } finally {
      if (prev !== undefined) process.env.STRAPI_WEBHOOK_SECRET = prev;
    }
  });

  it("maps an entry.publish event when the caller supplies routing", () => {
    const adapter = strapiAdapter({
      secret,
      onEvent: ({ event, payload }) =>
        event === "entry.publish"
          ? { task: "content.index", args: [{ model: payload.model }] }
          : null,
    });
    expect(
      adapter.map({ headers: {}, body: { event: "entry.publish", model: "article" } }),
    ).toEqual({ task: "content.index", args: [{ model: "article" }] });
    expect(adapter.map({ headers: {}, body: { event: "entry.update" } })).toBeNull();
  });
});
