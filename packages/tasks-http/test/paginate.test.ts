import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { paginateImpl, parseNextLink } from "../src/paginate.js";

describe("parseNextLink", () => {
  it("extracts the rel=next URL and ignores other rels", () => {
    const link =
      '<https://api/items?page=2>; rel="next", <https://api/items?page=9>; rel="last"';
    expect(parseNextLink(link)).toBe("https://api/items?page=2");
  });

  it("returns undefined when there is no next link", () => {
    expect(parseNextLink('<https://api/items?page=1>; rel="prev"')).toBeUndefined();
    expect(parseNextLink(null)).toBeUndefined();
  });
});

describe("paginateImpl", () => {
  it("follows the Link rel=next header across pages and flattens items", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: new Map([
          ["content-type", "application/json"],
          ["link", '<https://api/items?page=2>; rel="next"'],
        ]),
        text: async () => '{"items":[1,2]}',
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: new Map([["content-type", "application/json"]]),
        text: async () => '{"items":[3]}',
      });

    const res = await paginateImpl(
      fakeCtx(),
      { url: "https://api/items", query: { per: "2" }, itemsPath: "items" },
      { http: { fetch } } as any,
    );

    expect(fetch.mock.calls[0]![0]).toBe("https://api/items?per=2");
    expect(fetch.mock.calls[1]![0]).toBe("https://api/items?page=2");
    expect(res.pages).toHaveLength(2);
    expect(res.items).toEqual([1, 2, 3]);
    expect(res.count).toBe(3);
  });

  it("stops at maxPages even when a next link is present", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([
        ["content-type", "application/json"],
        ["link", '<https://api/next>; rel="next"'],
      ]),
      text: async () => "{}",
    }));
    const res = await paginateImpl(
      fakeCtx(),
      { url: "https://api/items", maxPages: 2 },
      { http: { fetch } } as any,
    );
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(res.pages).toHaveLength(2);
    expect(res.count).toBe(2);
  });

  it("throws on a 5xx so the durable retry fires", async () => {
    const fetch = vi.fn(async () => ({
      status: 500,
      ok: false,
      headers: new Map(),
      text: async () => "boom",
    }));
    await expect(
      paginateImpl(fakeCtx(), { url: "https://api/items" }, { http: { fetch } } as any),
    ).rejects.toThrow(/500/);
  });
});
