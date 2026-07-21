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

  it("makes a single attempt when no retry policy is configured (existing behavior)", async () => {
    const { impl, calls } = fakeFetch({ ok: false, status: 429, text: "rate limit exceeded" });
    const client = createHttpClient({ baseUrl: "https://x.test", fetchImpl: impl });

    await expect(client.call("/p")).rejects.toThrow(/429/);
    expect(calls.length).toBe(1);
  });
});

/**
 * A fake FetchLike returning a scripted sequence of responses, recording each
 * call. Each entry may carry `headers` (e.g. a Retry-After) so the backoff path
 * can be exercised without a real Response.
 */
function sequenceFetch(
  responses: Array<{ ok: boolean; status: number; body?: unknown; text?: string; headers?: Record<string, string> }>,
) {
  const calls: Array<{ url: string; init?: any }> = [];
  let i = 0;
  const impl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const res = responses[Math.min(i, responses.length - 1)]!;
    i += 1;
    const raw = res.text ?? (res.body !== undefined ? JSON.stringify(res.body) : "");
    const headers = res.headers ?? {};
    return {
      ok: res.ok,
      status: res.status,
      text: async () => raw,
      json: async () => JSON.parse(raw),
      headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    };
  };
  return { impl, calls };
}

describe("createHttpClient — bounded 429/5xx backoff (opt-in retry)", () => {
  it("retries a 429 and honors an integer Retry-After header (seconds)", async () => {
    const { impl, calls } = sequenceFetch([
      { ok: false, status: 429, text: "rate limit exceeded", headers: { "retry-after": "2" } },
      { ok: true, status: 200, body: { id: 1 } },
    ]);
    const slept: number[] = [];
    const client = createHttpClient({
      baseUrl: "https://x.test",
      fetchImpl: impl,
      retry: {
        maxRetries: 3,
        baseDelayMs: 500,
        sleep: async (ms) => {
          slept.push(ms);
        },
        random: () => 1,
      },
    });

    const out = await client.call("/services");

    expect(out).toEqual({ id: 1 });
    expect(calls.length).toBe(2); // one 429 + one success
    expect(slept).toEqual([2000]); // Retry-After: 2 seconds, honored verbatim
  });

  it("fails fast when Retry-After exceeds maxDelayMs instead of sleeping it (e.g. hourly create limit)", async () => {
    // Render's 20-creates/hour limit returns Retry-After ~827s. Absorbing it in
    // process would block the whole task silently for minutes. The client must
    // stop retrying and let the 429 propagate to the durable layer.
    const { impl, calls } = sequenceFetch([
      { ok: false, status: 429, text: '{"error":"rate limit exceeded"}', headers: { "retry-after": "827" } },
      { ok: true, status: 200, body: { id: 1 } }, // must NOT be reached
    ]);
    const slept: number[] = [];
    const client = createHttpClient({
      baseUrl: "https://x.test",
      fetchImpl: impl,
      retry: {
        maxRetries: 4,
        baseDelayMs: 500,
        maxDelayMs: 8000,
        sleep: async (ms) => {
          slept.push(ms);
        },
        random: () => 1,
      },
    });

    await expect(client.call("/services")).rejects.toThrow(/429/);
    expect(calls.length).toBe(1); // failed fast — no retry
    expect(slept).toEqual([]); // never slept the long Retry-After
  });

  it("uses exponential backoff with jitter when no Retry-After header is present", async () => {
    const { impl, calls } = sequenceFetch([
      { ok: false, status: 429, text: "rate limit exceeded" },
      { ok: false, status: 429, text: "rate limit exceeded" },
      { ok: true, status: 200, body: {} },
    ]);
    const slept: number[] = [];
    const client = createHttpClient({
      baseUrl: "https://x.test",
      fetchImpl: impl,
      retry: {
        maxRetries: 5,
        baseDelayMs: 100,
        // random() === 1 -> full jitter equals the exponential ceiling, so the
        // sequence is deterministic: base*2^0, base*2^1.
        random: () => 1,
        sleep: async (ms) => {
          slept.push(ms);
        },
      },
    });

    await client.call("/services");

    expect(calls.length).toBe(3);
    expect(slept).toEqual([100, 200]);
  });

  it("applies jitter as a fraction of the exponential ceiling", async () => {
    const { impl } = sequenceFetch([
      { ok: false, status: 503, text: "unavailable" },
      { ok: true, status: 200, body: {} },
    ]);
    const slept: number[] = [];
    const client = createHttpClient({
      baseUrl: "https://x.test",
      fetchImpl: impl,
      retry: {
        maxRetries: 3,
        baseDelayMs: 1000,
        random: () => 0.25, // quarter of the ceiling
        sleep: async (ms) => {
          slept.push(ms);
        },
      },
    });

    await client.call("/p");

    expect(slept).toEqual([250]); // 0.25 * (1000 * 2^0)
  });

  it("caps the exponential ceiling at maxDelayMs", async () => {
    const { impl } = sequenceFetch([
      { ok: false, status: 429, text: "x" },
      { ok: false, status: 429, text: "x" },
      { ok: false, status: 429, text: "x" },
      { ok: true, status: 200, body: {} },
    ]);
    const slept: number[] = [];
    const client = createHttpClient({
      baseUrl: "https://x.test",
      fetchImpl: impl,
      retry: {
        maxRetries: 5,
        baseDelayMs: 1000,
        maxDelayMs: 2000,
        random: () => 1,
        sleep: async (ms) => {
          slept.push(ms);
        },
      },
    });

    await client.call("/p");

    // ceilings would be 1000, 2000, 4000 -> capped to 1000, 2000, 2000.
    expect(slept).toEqual([1000, 2000, 2000]);
  });

  it("bounds repeated 429s to maxRetries + 1 attempts, then throws", async () => {
    const { impl, calls } = sequenceFetch([{ ok: false, status: 429, text: "rate limit exceeded" }]);
    const slept: number[] = [];
    const client = createHttpClient({
      baseUrl: "https://x.test",
      label: "Render API",
      fetchImpl: impl,
      retry: {
        maxRetries: 4,
        baseDelayMs: 10,
        random: () => 1,
        sleep: async (ms) => {
          slept.push(ms);
        },
      },
    });

    await expect(client.call("/services")).rejects.toThrow(/429/);
    expect(calls.length).toBe(5); // initial + 4 retries — amplification is bounded
    expect(slept.length).toBe(4); // slept before each retry, not after the final failure
  });

  it("does not retry a non-retryable 4xx (e.g. 400)", async () => {
    const { impl, calls } = sequenceFetch([{ ok: false, status: 400, text: "bad request" }]);
    const slept: number[] = [];
    const client = createHttpClient({
      baseUrl: "https://x.test",
      fetchImpl: impl,
      retry: {
        maxRetries: 4,
        baseDelayMs: 10,
        sleep: async (ms) => {
          slept.push(ms);
        },
      },
    });

    await expect(client.call("/p")).rejects.toThrow(/400/);
    expect(calls.length).toBe(1);
    expect(slept.length).toBe(0);
  });

  it("ignores an unparseable Retry-After and falls back to exponential backoff", async () => {
    const { impl } = sequenceFetch([
      { ok: false, status: 429, text: "x", headers: { "retry-after": "soon" } },
      { ok: true, status: 200, body: {} },
    ]);
    const slept: number[] = [];
    const client = createHttpClient({
      baseUrl: "https://x.test",
      fetchImpl: impl,
      retry: {
        maxRetries: 3,
        baseDelayMs: 300,
        random: () => 1,
        sleep: async (ms) => {
          slept.push(ms);
        },
      },
    });

    await client.call("/p");
    expect(slept).toEqual([300]);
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
