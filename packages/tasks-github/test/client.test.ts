import { describe, expect, it } from "vitest";
import { isPullRequest, parseRepo, toIssueDTO } from "../src/client.js";

describe("parseRepo", () => {
  it("parses owner/name", () => {
    expect(parseRepo("render-lab/demo")).toEqual({ owner: "render-lab", repo: "demo" });
  });
  it("trims surrounding whitespace", () => {
    expect(parseRepo("  a/b  ")).toEqual({ owner: "a", repo: "b" });
  });
  it("rejects a missing slash", () => {
    expect(() => parseRepo("nope")).toThrow(/owner\/name/);
  });
  it("rejects extra path segments", () => {
    expect(() => parseRepo("a/b/c")).toThrow();
  });
});

describe("isPullRequest", () => {
  it("is true when pull_request is present", () => {
    expect(isPullRequest({ pull_request: { url: "..." } })).toBe(true);
  });
  it("is false otherwise", () => {
    expect(isPullRequest({})).toBe(false);
  });
});

describe("toIssueDTO", () => {
  it("flattens fields and normalizes string + object labels", () => {
    const dto = toIssueDTO({
      number: 7,
      title: "Crash",
      body: null,
      html_url: "https://github.com/x/y/issues/7",
      created_at: "2026-07-01T00:00:00Z",
      user: { login: "alice" },
      labels: ["bug", { name: "p1" }, { name: null }],
    });
    expect(dto).toEqual({
      number: 7,
      title: "Crash",
      body: "",
      url: "https://github.com/x/y/issues/7",
      labels: ["bug", "p1"],
      createdAt: "2026-07-01T00:00:00Z",
      author: "alice",
    });
  });

  it("handles a null author", () => {
    const dto = toIssueDTO({
      number: 1,
      title: "t",
      html_url: "u",
      created_at: "c",
      labels: [],
    });
    expect(dto.author).toBeNull();
  });
});
