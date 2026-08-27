import type { FetchLike } from "./http.js";

/**
 * Google OAuth access tokens for the Google task packs.
 *
 * The Google packs (gmail, gcal, gdrive) originally required a pre-issued
 * `GOOGLE_ACCESS_TOKEN` and left acquisition to the caller. Those tokens expire
 * after about an hour, which is fine for a demo and useless for a workflow that
 * runs on a schedule: the token is stale long before the next run.
 *
 * This mints one from a refresh token when needed. `GOOGLE_ACCESS_TOKEN` still
 * wins when set, so existing setups behave exactly as before.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Refresh this many ms before expiry, so a token cannot lapse mid-request. */
const EXPIRY_MARGIN_MS = 60_000;

export interface GoogleAccessTokenOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
  /** Injectable clock for tests. Defaults to Date.now. */
  now?: () => number;
}

interface Cached {
  token: string;
  /** Epoch ms after which the token must be re-minted. */
  expiresAt: number;
}

/**
 * Build a token getter.
 *
 * Resolution order, checked on every call so a rotated env var is picked up:
 *
 * 1. `GOOGLE_ACCESS_TOKEN` - returned as-is, unchanged behavior.
 * 2. `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` + `GOOGLE_REFRESH_TOKEN` -
 *    exchanged for an access token and cached until shortly before it expires.
 * 3. Neither - throws the same message the packs threw before, so a
 *    misconfigured deployment fails the way its docs describe.
 *
 * The credential is read inside the returned function, never at import
 * (ADR-0007).
 */
export function googleAccessToken(
  opts: GoogleAccessTokenOptions = {},
): () => Promise<string> {
  const env = opts.env ?? process.env;
  const now = opts.now ?? (() => Date.now());
  let cached: Cached | null = null;
  /** In-flight exchange, so concurrent calls mint once rather than racing. */
  let inFlight: Promise<string> | null = null;

  const mint = async (): Promise<string> => {
    const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
    const body = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      refresh_token: env.GOOGLE_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }).toString();

    const res = await doFetch(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const text = typeof res.text === "function" ? await res.text() : "";
    if (!res.ok) {
      // Surfaced rather than swallowed, so the durable task retry decides
      // (ADR-0005). A revoked refresh token fails every attempt, which is the
      // correct outcome: it needs a human, not another retry.
      throw new Error(
        `Google OAuth token exchange failed (${res.status}): ${text.slice(0, 300)}`,
      );
    }
    let parsed: { access_token?: string; expires_in?: number };
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      throw new Error(
        `Google OAuth token exchange returned unparseable JSON: ${text.slice(0, 200)}`,
      );
    }
    if (!parsed.access_token) {
      throw new Error(
        "Google OAuth token exchange returned no access_token. Check GOOGLE_REFRESH_TOKEN.",
      );
    }
    const ttlMs = (parsed.expires_in ?? 3600) * 1000;
    cached = {
      token: parsed.access_token,
      expiresAt: now() + Math.max(0, ttlMs - EXPIRY_MARGIN_MS),
    };
    return cached.token;
  };

  return async (): Promise<string> => {
    const direct = env.GOOGLE_ACCESS_TOKEN;
    if (direct) return direct;

    const canMint =
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN;
    if (!canMint) {
      throw new Error(
        "GOOGLE_ACCESS_TOKEN is required for the Google tasks. Alternatively set " +
          "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN to mint " +
          "one from a refresh token.",
      );
    }

    if (cached && now() < cached.expiresAt) return cached.token;
    // Collapse concurrent misses onto one exchange.
    inFlight ??= mint().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}
