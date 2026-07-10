import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { githubAdapter, verifyGithubSignature } from "../src/webhooks/index.js";

function sign(secret: string, body: string): string {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifyGithubSignature", () => {
  const secret = "s3cr3t";
  const body = '{"action":"opened"}';

  it("accepts a valid signature", () => {
    expect(verifyGithubSignature(secret, body, sign(secret, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyGithubSignature(secret, body + "x", sign(secret, body))).toBe(false);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifyGithubSignature(secret, body, sign("other", body))).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifyGithubSignature(secret, body, undefined)).toBe(false);
  });
});

describe("githubAdapter", () => {
  const secret = "s3cr3t";

  it("verifies with the provided secret against x-hub-signature-256", () => {
    const body = '{"action":"opened"}';
    const adapter = githubAdapter({ secret, onEvent: () => null });
    expect(adapter.verify({ headers: { "x-hub-signature-256": sign(secret, body) }, rawBody: body })).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("maps an issues.opened event when the caller supplies routing", () => {
    const adapter = githubAdapter({
      secret,
      onEvent: ({ event, payload }) =>
        event === "issues" && payload.action === "opened" && typeof payload.repository?.full_name === "string"
          ? { task: "triage.runTriage", args: [{ repo: payload.repository.full_name }] }
          : null,
    });
    expect(
      adapter.map({
        headers: { "x-github-event": "issues" },
        body: { action: "opened", repository: { full_name: "acme/api" } },
      }),
    ).toEqual({ task: "triage.runTriage", args: [{ repo: "acme/api" }] });
  });

  it("ignores events the caller mapping does not handle", () => {
    const adapter = githubAdapter({
      secret,
      onEvent: ({ event, payload }) =>
        event === "issues" && payload.action === "opened" ? { task: "notify", args: [] } : null,
    });
    expect(
      adapter.map({
        headers: { "x-github-event": "issues" },
        body: { action: "closed", repository: { full_name: "a/b" } },
      }),
    ).toBeNull();
    expect(adapter.map({ headers: { "x-github-event": "push" }, body: {} })).toBeNull();
  });

  it("honors a custom onEvent", () => {
    const adapter = githubAdapter({
      secret,
      onEvent: ({ event }) => (event === "star" ? { task: "notify", args: [] } : null),
    });
    expect(adapter.map({ headers: { "x-github-event": "star" }, body: {} })).toEqual({
      task: "notify",
      args: [],
    });
  });
});
