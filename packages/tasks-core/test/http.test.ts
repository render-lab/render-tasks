import { describe, expect, it, vi } from "vitest";
import { createHttpClient, throwIfNotOk, type FetchLike } from "../src/http.js";

/** A fake FetchLike that records its call and returns a canned response. */
function fakeFetch(res: {
  ok: boolean;
  status: number;
  body?: unknown;
  text?: string;
}) {
  const calls: Array<{ url: string; init?: any }> = [];
  const impl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    // A real Response derives its text and json from one body; keep them
    // consistent so the empty-body path is exercised faithfully.
    const raw = res.text ?? (res.body !== undefined ? JSON.stringify(res.body) : "");
    return {
      ok: res.ok,
      status: res.status,
      text: async () => raw,
      json: async () => JSON.parse(raw),
    };
  };
  return { impl, calls };
}

describe("createHttpClient", () => {
  it("builds URL from baseUrl + path, applies auth + content-type, parses JSON", async () => {
    const { impl, calls } = fakeFetch({ ok: true, status: 200, body: { id: 7 } });
    const client = createHttpClient({
      baseUrl: "https://api.example.com/v1",
      auth: () => ({ "PRIVATE-TOKEN": "secret" }),
      label: "Example API",
      fetchImpl: impl,
    });

    const out = await client.call("/things/7");

    expect(out).toEqual({ id: 7 });
    expect(calls[0]!.url).toBe("https://api.example.com/v1/things/7");
    expect(calls[0]!.init.method).toBe("GET");
    expect(calls[0]!.init.headers).toMatchObject({
      "content-type": "application/json",
      "PRIVATE-TOKEN": "secret",
    });
    expect(calls[0]!.init.body).toBeUndefined();
  });

  it("serializes the body as JSON and forwards the method", async () => {
    const { impl, calls } = fakeFetch({ ok: true, status: 201, body: {} });
    const client = createHttpClient({ baseUrl: "https://x.test", fetchImpl: impl });

    await client.call("/notes", { method: "POST", body: { text: "hi" } });

    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.body).toBe(JSON.stringify({ text: "hi" }));
  });

  it("resolves a lazy baseUrl builder at call time", async () => {
    const { impl, calls } = fakeFetch({ ok: true, status: 200, body: {} });
    let host = "https://a.test";
    const client = createHttpClient({ baseUrl: () => host, fetchImpl: impl });

    host = "https://b.test";
    await client.call("/p");

    expect(calls[0]!.url).toBe("https://b.test/p");
  });

  it("reads auth lazily (not at construction) so a missing secret fails on first call", async () => {
    const { impl } = fakeFetch({ ok: true, status: 200, body: {} });
    const auth = vi.fn(() => {
      throw new Error("TOKEN is required");
    });
    const client = createHttpClient({ baseUrl: "https://x.test", auth, fetchImpl: impl });

    expect(auth).not.toHaveBeenCalled();
    await expect(client.call("/p")).rejects.toThrow(/TOKEN is required/);
  });

  it("sends rawBody verbatim (no JSON re-encoding) and honors a content-type override", async () => {
    const { impl, calls } = fakeFetch({ ok: true, status: 200, body: {} });
    const client = createHttpClient({ baseUrl: "https://x.test", fetchImpl: impl });

    await client.call("/upload", {
      method: "POST",
      rawBody: "a=1&b=2",
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });

    expect(calls[0]!.init.body).toBe("a=1&b=2");
    expect(calls[0]!.init.headers["content-type"]).toBe(
      "application/x-www-form-urlencoded",
    );
  });

  it("returns the raw text body when responseType is 'text'", async () => {
    const { impl } = fakeFetch({ ok: true, status: 200, text: "ok" });
    const client = createHttpClient({ baseUrl: "https://x.test", fetchImpl: impl });

    const out = await client.call("/webhook", { method: "POST", responseType: "text" });

    expect(out).toBe("ok");
  });

  it("returns undefined for an empty body (e.g. a 204) instead of crashing json()", async () => {
    const { impl } = fakeFetch({ ok: true, status: 204 });
    const client = createHttpClient({ baseUrl: "https://x.test", fetchImpl: impl });

    const out = await client.call("/things/7", { method: "DELETE" });

    expect(out).toBeUndefined();
  });

  it("throws with vendor + path + status + body on a non-2xx response", async () => {
    const { impl } = fakeFetch({ ok: false, status: 500, text: "boom" });
    const client = createHttpClient({
      baseUrl: "https://x.test",
      label: "Example API",
      fetchImpl: impl,
    });

    await expect(client.call("/p")).rejects.toThrow("Example API /p failed: 500 boom");
  });
});

describe("throwIfNotOk", () => {
  it("is a no-op on an ok response", async () => {
    await expect(
      throwIfNotOk({ ok: true, status: 200, text: async () => "" }, "X"),
    ).resolves.toBeUndefined();
  });

  it("trims cleanly when the body text is empty", async () => {
    await expect(
      throwIfNotOk({ ok: false, status: 404, text: async () => "" }, "X /p"),
    ).rejects.toThrow("X /p failed: 404");
  });

  it("survives a failing text() read (status still surfaces)", async () => {
    await expect(
      throwIfNotOk(
        {
          ok: false,
          status: 502,
          text: async () => {
            throw new Error("stream error");
          },
        },
        "X /p",
      ),
    ).rejects.toThrow("X /p failed: 502");
  });
});
