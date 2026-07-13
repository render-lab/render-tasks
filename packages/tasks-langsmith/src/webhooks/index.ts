import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

// Registration-free webhook adapter (ADR-0017): this subpath must not import the
// package root, call task(), construct a LangSmith client, or read credentials
// at import time. It imports only node:crypto, the `@render-lab/triggers` types,
// and its own local types. The signing secret is read inside verify() only.
//
// Scope: this adapter verifies LangSmith *Engine* events — the signed event
// contract LangSmith delivers with an `X-LangSmith-Signature` header. It does
// NOT verify unsigned LangSmith automation webhooks; those carry no signature to
// check and must be routed by the generic trigger server instead.

/** The three documented LangSmith Engine event types. */
export type LangSmithEngineEventType =
  | "issue.created"
  | "issue.trace.added"
  | "issue.agent_run.failed";

/** An Engine "issue" object, present on `issue.created` and `issue.trace.added`. */
export interface LangSmithIssueObject {
  id: string;
  name: string;
  description: string;
  severity: 0 | 1 | 2 | 3;
  tenant_id: string;
  tenant_name: string;
  session_id: string;
  session_name: string;
  url: string;
}

/** A trace attached to an issue on `issue.trace.added`. */
export interface LangSmithTraceObject {
  run_id: string;
  trace_id: string;
  start_time: string;
  comment?: string | null;
}

/** A failed agent run, present on `issue.agent_run.failed`. */
export interface LangSmithFailedRunObject {
  tenant_id: string;
  tenant_name: string;
  session_id: string;
  session_name: string;
  url: string;
  thread_id: string;
  run_id?: string;
  status: string;
  error_message?: string;
  occurred_at: string;
}

/** A verified LangSmith Engine event, discriminated by `type`. */
export type LangSmithEngineEvent =
  | {
      id: string;
      type: "issue.created";
      created: number;
      request_id: string;
      data: { object: LangSmithIssueObject };
    }
  | {
      id: string;
      type: "issue.trace.added";
      created: number;
      request_id: string;
      data: {
        object: LangSmithIssueObject;
        trace: LangSmithTraceObject;
      };
    }
  | {
      id: string;
      type: "issue.agent_run.failed";
      created: number;
      request_id: string;
      data: { object: LangSmithFailedRunObject };
    };

/**
 * An event handed to `onEvent`. A recognized `type` narrows to
 * `LangSmithEngineEvent`; any other `type` passes through as an open shape so a
 * caller can ignore or route future event types. Unknown events are NOT claimed
 * to be verified schemas — only their signature and JSON shape are checked.
 */
export type LangSmithEngineEventInput =
  | LangSmithEngineEvent
  | { id?: string; type: string; [key: string]: unknown };

export interface LangSmithEngineAdapterOptions {
  /** Engine signing secret. Defaults to env LANGSMITH_ENGINE_WEBHOOK_SECRET, read only in verify(). */
  secret?: string;
  /** Map a verified Engine event to a task dispatch, or null to ignore it. */
  onEvent: (event: LangSmithEngineEventInput) => WebhookDispatch | null;
}

/** The documented Engine event types, for narrowing in callers if desired. */
export const LANGSMITH_ENGINE_EVENT_TYPES: readonly LangSmithEngineEventType[] = [
  "issue.created",
  "issue.trace.added",
  "issue.agent_run.failed",
];

/**
 * Verify LangSmith's `X-LangSmith-Signature`: `sha256=` + HMAC-SHA256(secret,
 * rawBody), compared in constant time over the exact raw body. The header must
 * start with the `sha256=` prefix; the digests are compared only after an
 * equal-length check (timingSafeEqual throws on unequal lengths, and the hex
 * digest length is fixed, not secret).
 */
export function verifyLangSmithEngineSignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  if (!signature || !signature.startsWith("sha256=")) return false;
  const expected =
    "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A LangSmith Engine webhook adapter: HMAC-verified, event-mapped to a dispatch. */
export function langSmithEngineAdapter(
  options: LangSmithEngineAdapterOptions,
): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret =
        options.secret ?? process.env.LANGSMITH_ENGINE_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyLangSmithEngineSignature(
        secret,
        req.rawBody,
        req.headers["x-langsmith-signature"],
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as LangSmithEngineEventInput;
      if (typeof payload.type !== "string") return null;
      return onEvent(payload);
    },
  };
}
