import { describe, expect, it } from "vitest";
import {
  computeContentfulSignature,
  contentfulAdapter,
  verifyContentfulRequest,
  type CanonicalRequest,
} from "../src/webhooks/index.js";

const secret = "s3cr3t";
const path = "/webhooks/contentful";

/**
 * Build the signed headers a genuine Contentful request would carry, using the
 * same canonical-string algorithm the toolkit signs with. The signed-headers set
 * covers the timestamp + signed-headers headers plus the topic header.
 */
function signedHeaders(timestamp: number, extra: Record<string, string> = {}): Record<string, string> {
  const base: Record<string, string> = {
    "x-contentful-timestamp": String(timestamp),
    "x-contentful-topic": "ContentManagement.Entry.publish",
    ...extra,
  };
  const names = [...Object.keys(base), "x-contentful-signed-headers"];
  const headersForSigning = { ...base, "x-contentful-signed-headers": names.sort().join(",") };
  const signature = computeContentfulSignature(
    secret,
    { method: "POST", path, headers: headersForSigning, body: BODY },
    names,
  );
  return { ...headersForSigning, "x-contentful-signature": signature };
}

const BODY = '{"sys":{"id":"e1","type":"Entry"}}';
const NOW = 1_800_000_000_000;

describe("verifyContentfulRequest", () => {
  it("accepts a validly signed request", () => {
    const req: CanonicalRequest = {
      method: "POST",
      path,
      headers: signedHeaders(NOW),
      body: BODY,
    };
    expect(verifyContentfulRequest(secret, req, 30, () => NOW)).toBe(true);
  });

  it("rejects a tampered body", () => {
    const req: CanonicalRequest = {
      method: "POST",
      path,
      headers: signedHeaders(NOW),
      body: BODY + "x",
    };
    expect(verifyContentfulRequest(secret, req, 30, () => NOW)).toBe(false);
  });

  it("rejects the wrong secret", () => {
    const req: CanonicalRequest = { method: "POST", path, headers: signedHeaders(NOW), body: BODY };
    expect(verifyContentfulRequest("other", req, 30, () => NOW)).toBe(false);
  });

  it("rejects an expired request", () => {
    const req: CanonicalRequest = { method: "POST", path, headers: signedHeaders(NOW), body: BODY };
    expect(verifyContentfulRequest(secret, req, 30, () => NOW + 60_000)).toBe(false);
  });

  it("rejects missing signature material", () => {
    const req: CanonicalRequest = { method: "POST", path, headers: {}, body: BODY };
    expect(verifyContentfulRequest(secret, req, 30, () => NOW)).toBe(false);
  });
});

describe("contentfulAdapter", () => {
  it("verifies and maps a topic to a dispatch", () => {
    const adapter = contentfulAdapter({
      secret,
      path,
      now: () => NOW,
      onEvent: ({ topic, payload }) =>
        topic === "ContentManagement.Entry.publish"
          ? { task: "content.index", args: [{ id: payload.sys?.id }] }
          : null,
    });
    const headers = signedHeaders(NOW);
    expect(adapter.verify({ headers, rawBody: BODY })).toBe(true);
    expect(
      adapter.map({ headers, body: { sys: { id: "e1", type: "Entry" } } }),
    ).toEqual({ task: "content.index", args: [{ id: "e1" }] });
  });

  it("ignores unmapped topics", () => {
    const adapter = contentfulAdapter({
      secret,
      path,
      now: () => NOW,
      onEvent: ({ topic }) =>
        topic === "ContentManagement.Entry.publish" ? { task: "x", args: [] } : null,
    });
    expect(
      adapter.map({
        headers: { "x-contentful-topic": "ContentManagement.Entry.save" },
        body: {},
      }),
    ).toBeNull();
  });
});
