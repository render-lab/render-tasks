import { generateKeyPairSync } from "node:crypto";
import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";
import { describe, expect, it, vi } from "vitest";
import { octokitOptions, octokitPort } from "../src/client.js";

const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .privateKey.export({ type: "pkcs1", format: "pem" })
  .toString();

const appEnv = {
  GITHUB_APP_ID: "12345",
  GITHUB_APP_PRIVATE_KEY: privateKey,
  GITHUB_APP_INSTALLATION_ID: "678",
};

describe("octokitOptions", () => {
  it("sends no auth when nothing is set", () => {
    expect(octokitOptions({}).auth).toBeUndefined();
  });

  it("uses GITHUB_TOKEN when only it is set", () => {
    expect(octokitOptions({ GITHUB_TOKEN: "ghp_x" })).toEqual({ auth: "ghp_x" });
  });

  it("uses app auth when all three app variables are set", () => {
    expect(octokitOptions(appEnv)).toEqual({
      authStrategy: createAppAuth,
      auth: { appId: "12345", privateKey, installationId: "678" },
    });
  });

  it("prefers app auth over GITHUB_TOKEN", () => {
    const opts = octokitOptions({ ...appEnv, GITHUB_TOKEN: "ghp_x" });
    expect(opts.authStrategy).toBe(createAppAuth);
  });

  it("throws on a partial app config, naming the missing variables", () => {
    expect(() => octokitOptions({ GITHUB_APP_ID: "1" })).toThrow(
      "GitHub App auth needs GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, and GITHUB_APP_INSTALLATION_ID. Missing: GITHUB_APP_PRIVATE_KEY, GITHUB_APP_INSTALLATION_ID.",
    );
    expect(() =>
      octokitOptions({ GITHUB_APP_ID: "1", GITHUB_APP_PRIVATE_KEY: privateKey }),
    ).toThrow("Missing: GITHUB_APP_INSTALLATION_ID.");
  });

  it("replaces literal \\n escapes in the key with newlines", () => {
    const escaped = privateKey.replace(/\n/g, "\\n");
    const opts = octokitOptions({ ...appEnv, GITHUB_APP_PRIVATE_KEY: escaped });
    expect((opts.auth as { privateKey: string }).privateKey).toBe(privateKey);
  });
});

interface Call {
  method: string;
  url: string;
  authorization: string;
}

/** A fake fetch that records calls and answers the token exchange and one API route. */
function fakeFetch(tokenStatus = 201) {
  const calls: Call[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    calls.push({
      method: init.method ?? "GET",
      url,
      authorization: headers.get("authorization") ?? "",
    });
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    if (url.endsWith("/access_tokens")) {
      if (tokenStatus !== 201) return json(tokenStatus, { message: "Bad credentials" });
      const expiresAt = new Date(Date.now() + 3600_000).toISOString();
      return json(201, { token: "ghs_installation", expires_at: expiresAt });
    }
    return json(200, { id: 1, full_name: "render-lab/demo" });
  };
  return { fetch, calls };
}

function jwtClaims(authorization: string): { iss: unknown } {
  const payload = authorization.replace(/^bearer /i, "").split(".")[1];
  return JSON.parse(Buffer.from(payload, "base64url").toString());
}

describe("GitHub App token flow", () => {
  it("mints an installation token with a JWT, then uses it for the API call", async () => {
    const { fetch, calls } = fakeFetch();
    const octokit = new Octokit({ ...octokitOptions(appEnv), request: { fetch } });
    await octokit.repos.get({ owner: "render-lab", repo: "demo" });

    expect(calls).toHaveLength(2);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toBe("https://api.github.com/app/installations/678/access_tokens");
    expect(jwtClaims(calls[0].authorization).iss).toBe("12345");
    expect(calls[1].url).toBe("https://api.github.com/repos/render-lab/demo");
    expect(calls[1].authorization).toBe("token ghs_installation");
  });

  it("reuses the cached token on the next call", async () => {
    const { fetch, calls } = fakeFetch();
    const octokit = new Octokit({ ...octokitOptions(appEnv), request: { fetch } });
    await octokit.repos.get({ owner: "render-lab", repo: "demo" });
    await octokit.repos.get({ owner: "render-lab", repo: "demo" });

    expect(calls.filter((c) => c.url.endsWith("/access_tokens"))).toHaveLength(1);
    expect(calls).toHaveLength(3);
  });

  it("rejects with the status when the token exchange returns 401", async () => {
    const { fetch } = fakeFetch(401);
    const octokit = new Octokit({ ...octokitOptions(appEnv), request: { fetch } });
    await expect(octokit.repos.get({ owner: "render-lab", repo: "demo" })).rejects.toMatchObject({
      status: 401,
    });
  });

  it("reports a failed token exchange from search", async () => {
    const { fetch } = fakeFetch(401);
    vi.stubGlobal("fetch", fetch);
    try {
      await expect(
        octokitPort(appEnv).searchCode("repo:render-lab/demo x", 1),
      ).rejects.toMatchObject({
        status: 401,
        message: expect.stringContaining("Bad credentials"),
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
