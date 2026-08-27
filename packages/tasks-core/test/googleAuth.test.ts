import { describe, expect, it, vi } from "vitest";
import { googleAccessToken } from "../src/googleAuth.js";

const REFRESH_ENV = {
  GOOGLE_CLIENT_ID: "cid",
  GOOGLE_CLIENT_SECRET: "secret",
  GOOGLE_REFRESH_TOKEN: "refresh",
} as NodeJS.ProcessEnv;

/** A fetch that answers the token endpoint with the given payload. */
const tokenFetch = (
  payload: object,
  init: { ok?: boolean; status?: number } = {},
) =>
  vi.fn(async () => ({
    ok: init.ok ?? true,
    status: init.status ?? 200,
    text: async () => JSON.stringify(payload),
  })) as any;

describe("googleAccessToken", () => {
  it("returns GOOGLE_ACCESS_TOKEN as-is, without any exchange", async () => {
    const fetchImpl = vi.fn();
    const get = googleAccessToken({
      env: { GOOGLE_ACCESS_TOKEN: "direct-token" } as NodeJS.ProcessEnv,
      fetchImpl,
    });

    await expect(get()).resolves.toBe("direct-token");
    // Existing deployments must keep working exactly as before.
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("prefers GOOGLE_ACCESS_TOKEN even when a refresh token is also present", async () => {
    const fetchImpl = vi.fn();
    const get = googleAccessToken({
      env: { ...REFRESH_ENV, GOOGLE_ACCESS_TOKEN: "direct" } as NodeJS.ProcessEnv,
      fetchImpl,
    });

    await expect(get()).resolves.toBe("direct");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("mints from the refresh triple, posting a form-encoded grant", async () => {
    const fetchImpl = tokenFetch({ access_token: "minted", expires_in: 3600 });
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl });

    await expect(get()).resolves.toBe("minted");

    const [url, req] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(req.method).toBe("POST");
    expect(req.headers["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(req.body).toContain("grant_type=refresh_token");
    expect(req.body).toContain("refresh_token=refresh");
  });

  it("caches the token instead of exchanging on every call", async () => {
    const fetchImpl = tokenFetch({ access_token: "minted", expires_in: 3600 });
    let clock = 0;
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl, now: () => clock });

    await get();
    clock += 60_000;
    await get();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("re-mints once the token is inside the expiry margin", async () => {
    const fetchImpl = tokenFetch({ access_token: "minted", expires_in: 3600 });
    let clock = 0;
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl, now: () => clock });

    await get();
    // expires_in 3600s minus the 60s margin, so just past 3540s must re-mint.
    clock += 3_541_000;
    await get();

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("treats a short-lived token's margin as immediate rather than negative", async () => {
    const fetchImpl = tokenFetch({ access_token: "brief", expires_in: 10 });
    let clock = 0;
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl, now: () => clock });

    await get();
    await get();

    // A 10s TTL is entirely inside the 60s margin, so each call re-mints rather
    // than caching against a timestamp in the past.
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("collapses concurrent misses onto a single exchange", async () => {
    const fetchImpl = tokenFetch({ access_token: "minted", expires_in: 3600 });
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl });

    const [a, b, c] = await Promise.all([get(), get(), get()]);

    expect([a, b, c]).toEqual(["minted", "minted", "minted"]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("throws a message naming both options when nothing is configured", async () => {
    const get = googleAccessToken({ env: {} as NodeJS.ProcessEnv, fetchImpl: vi.fn() });

    await expect(get()).rejects.toThrow(/GOOGLE_ACCESS_TOKEN is required/);
    await expect(get()).rejects.toThrow(/GOOGLE_REFRESH_TOKEN/);
  });

  it("does not try to mint from a partial refresh triple", async () => {
    const fetchImpl = vi.fn();
    const get = googleAccessToken({
      env: { GOOGLE_CLIENT_ID: "cid", GOOGLE_REFRESH_TOKEN: "r" } as NodeJS.ProcessEnv,
      fetchImpl,
    });

    await expect(get()).rejects.toThrow(/GOOGLE_ACCESS_TOKEN is required/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("surfaces a rejected exchange, so the durable retry decides", async () => {
    const fetchImpl = tokenFetch({ error: "invalid_grant" }, { ok: false, status: 400 });
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl });

    await expect(get()).rejects.toThrow(/token exchange failed \(400\).*invalid_grant/s);
  });

  it("reports unparseable JSON rather than yielding undefined", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "<html>gateway error</html>",
    })) as any;
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl });

    await expect(get()).rejects.toThrow(/unparseable JSON/);
  });

  it("rejects a 200 response that carries no access_token", async () => {
    const fetchImpl = tokenFetch({ expires_in: 3600 });
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl });

    await expect(get()).rejects.toThrow(/no access_token/);
  });

  it("retries the exchange after a failure rather than caching the error", async () => {
    let attempt = 0;
    const fetchImpl = vi.fn(async () => {
      attempt++;
      return attempt === 1
        ? { ok: false, status: 500, text: async () => "upstream" }
        : { ok: true, status: 200, text: async () => JSON.stringify({ access_token: "ok", expires_in: 3600 }) };
    }) as any;
    const get = googleAccessToken({ env: REFRESH_ENV, fetchImpl });

    await expect(get()).rejects.toThrow(/500/);
    await expect(get()).resolves.toBe("ok");
  });
});
