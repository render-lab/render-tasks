import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { requestImpl } from "../src/request.js";

describe("requestImpl", () => {
  it("returns status/ok/body and parses JSON bodies", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "application/json"]]),
      text: async () => '{"a":1}',
    }));
    const res = await requestImpl(
      fakeCtx(),
      { url: "https://x/y", query: { q: "1" } },
      { http: { fetch } } as any,
    );
    expect(fetch.mock.calls[0]![0]).toBe("https://x/y?q=1");
    expect(res.status).toBe(200);
    expect(res.ok).toBe(true);
    expect(res.json).toEqual({ a: 1 });
    expect(res.body).toBe('{"a":1}');
    expect(res.headers).toEqual({ "content-type": "application/json" });
  });

  it("does not set json for non-JSON content types", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "text/plain"]]),
      text: async () => "hello",
    }));
    const res = await requestImpl(fakeCtx(), { url: "https://x" }, { http: { fetch } } as any);
    expect(res.body).toBe("hello");
    expect(res.json).toBeUndefined();
  });

  it("serializes an object body as JSON and defaults content-type", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map(),
      text: async () => "",
    }));
    await requestImpl(
      fakeCtx(),
      { url: "https://x", method: "POST", body: { hi: "there" } },
      { http: { fetch } } as any,
    );
    const init = fetch.mock.calls[0]![1] as any;
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"hi":"there"}');
    expect(init.headers["content-type"]).toBe("application/json");
  });

  it("throws on a 5xx so the durable retry fires", async () => {
    const fetch = vi.fn(async () => ({
      status: 503,
      ok: false,
      headers: new Map(),
      text: async () => "down",
    }));
    await expect(
      requestImpl(fakeCtx(), { url: "https://x" }, { http: { fetch } } as any),
    ).rejects.toThrow(/503/);
  });

  it("returns 4xx responses without throwing (not transient)", async () => {
    const fetch = vi.fn(async () => ({
      status: 404,
      ok: false,
      headers: new Map(),
      text: async () => "nope",
    }));
    const res = await requestImpl(fakeCtx(), { url: "https://x" }, { http: { fetch } } as any);
    expect(res.status).toBe(404);
    expect(res.ok).toBe(false);
  });
});
