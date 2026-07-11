import { describe, expect, it } from "vitest";
import { gitlabAdapter, verifyGitlabToken } from "../src/webhooks/index.js";

describe("verifyGitlabToken", () => {
  const secret = "s3cr3t";

  it("accepts the correct token", () => {
    expect(verifyGitlabToken(secret, "s3cr3t")).toBe(true);
  });
  it("rejects a wrong token", () => {
    expect(verifyGitlabToken(secret, "nope")).toBe(false);
  });
  it("rejects a token of the same length but different value", () => {
    expect(verifyGitlabToken(secret, "s3cr3T")).toBe(false);
  });
  it("rejects a missing token", () => {
    expect(verifyGitlabToken(secret, undefined)).toBe(false);
  });
});

describe("gitlabAdapter", () => {
  const secret = "s3cr3t";

  it("verifies with the provided secret against x-gitlab-token", () => {
    const adapter = gitlabAdapter({ secret, onEvent: () => null });
    expect(adapter.verify({ headers: { "x-gitlab-token": secret }, rawBody: "" })).toBe(true);
    expect(adapter.verify({ headers: { "x-gitlab-token": "wrong" }, rawBody: "" })).toBe(false);
    expect(adapter.verify({ headers: {}, rawBody: "" })).toBe(false);
  });

  it("maps a Merge Request Hook event when the caller supplies routing", () => {
    const adapter = gitlabAdapter({
      secret,
      onEvent: ({ event, payload }) =>
        event === "Merge Request Hook" && payload.object_kind === "merge_request"
          ? { task: "gitlab.mergeWhenGreen", args: [{ kind: payload.object_kind }] }
          : null,
    });
    expect(
      adapter.map({
        headers: { "x-gitlab-event": "Merge Request Hook" },
        body: { object_kind: "merge_request" },
      }),
    ).toEqual({ task: "gitlab.mergeWhenGreen", args: [{ kind: "merge_request" }] });
  });

  it("ignores events the caller mapping does not handle", () => {
    const adapter = gitlabAdapter({
      secret,
      onEvent: ({ event }) =>
        event === "Merge Request Hook" ? { task: "notify", args: [] } : null,
    });
    expect(
      adapter.map({ headers: { "x-gitlab-event": "Push Hook" }, body: {} }),
    ).toBeNull();
  });
});
