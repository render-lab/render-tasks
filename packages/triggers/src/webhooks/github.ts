import { createHmac, timingSafeEqual } from "node:crypto";
import type { WebhookAdapter, WebhookContext, WebhookDispatch, WebhookRequest } from "./types.js";

export interface GitHubAdapterOptions {
  /** Webhook secret. Defaults to env GITHUB_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Map a verified GitHub event to a task dispatch, or null to ignore it.
   * `event` is the X-GitHub-Event header (e.g. "issues"); `payload` is the body.
   * Defaults to: issues.opened -> triage.runTriage for that repo.
   */
  onEvent?: (ctx: { event: string; payload: GitHubPayload }) => WebhookDispatch | null;
}

interface GitHubPayload {
  action?: string;
  repository?: { full_name?: string };
  [key: string]: unknown;
}

/**
 * Verify GitHub's `X-Hub-Signature-256`: `sha256=` + HMAC-SHA256(secret, rawBody),
 * compared in constant time.
 */
export function verifyGithubSignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const defaultOnEvent = (ctx: {
  event: string;
  payload: GitHubPayload;
}): WebhookDispatch | null => {
  if (ctx.event === "issues" && ctx.payload.action === "opened") {
    const repo = ctx.payload.repository?.full_name;
    if (typeof repo === "string") {
      return { task: "triage.runTriage", args: [{ repo }] };
    }
  }
  return null;
};

/** A GitHub webhook adapter: HMAC-verified, event-mapped to a task dispatch. */
export function githubAdapter(options: GitHubAdapterOptions = {}): WebhookAdapter {
  const onEvent = options.onEvent ?? defaultOnEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.GITHUB_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyGithubSignature(secret, req.rawBody, req.headers["x-hub-signature-256"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const event = ctx.headers["x-github-event"] ?? "";
      return onEvent({ event, payload: (ctx.body ?? {}) as GitHubPayload });
    },
  };
}
