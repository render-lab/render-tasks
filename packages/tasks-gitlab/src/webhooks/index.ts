import { timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface GitlabAdapterOptions {
  /** Webhook secret token. Defaults to env GITLAB_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Map a verified GitLab event to a task dispatch, or null to ignore it.
   * `event` is the X-Gitlab-Event header (e.g. "Merge Request Hook"); `payload`
   * is the body.
   */
  onEvent: (ctx: { event: string; payload: GitLabPayload }) => WebhookDispatch | null;
}

export interface GitLabPayload {
  object_kind?: string;
  [key: string]: unknown;
}

/**
 * Verify GitLab's `X-Gitlab-Token`: a plaintext secret token (not an HMAC),
 * compared against the configured secret in constant time.
 */
export function verifyGitlabToken(secret: string, token: string | undefined): boolean {
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  // Length check first: timingSafeEqual throws on unequal lengths, and the two
  // tokens can differ in length (unlike a fixed-width digest).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A GitLab webhook adapter: token-verified, event-mapped to a task dispatch. */
export function gitlabAdapter(options: GitlabAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.GITLAB_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyGitlabToken(secret, req.headers["x-gitlab-token"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const event = ctx.headers["x-gitlab-event"] ?? "";
      return onEvent({ event, payload: (ctx.body ?? {}) as GitLabPayload });
    },
  };
}
