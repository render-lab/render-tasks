import { timingSafeEqual } from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { renderDispatcher, type WorkflowDispatcher } from "./dispatch.js";
import type { WebhookAdapter } from "./webhooks/types.js";

export interface DispatchServerOptions {
  /** Workflow slug to dispatch to. Defaults to env WORKFLOW_SLUG. */
  workflowSlug?: string;
  /** Bearer token required on POST /tasks/*. Defaults to env DISPATCH_TOKEN. */
  token?: string;
  /** Named webhook adapters, mounted at POST /webhooks/:name. */
  webhooks?: Record<string, WebhookAdapter>;
  /** Injectable dispatcher (tests pass a fake; defaults to the Render SDK). */
  dispatcher?: WorkflowDispatcher;
  /** Cap for the bounded ?wait=1 sync response. Default 25000ms. */
  waitTimeoutMs?: number;
  /**
   * Max request body size accepted, on every route including ones you mount. Must be
   * a nonnegative integer. Default 1 MiB.
   */
  maxBodyBytes?: number;
}

/**
 * Default cap on a request body, in bytes (1 MiB). Exported so a consumer choosing
 * its own `maxBodyBytes` can align with this one instead of repeating the number.
 */
export const DEFAULT_MAX_BODY_BYTES = 1_048_576;

/** Constant-time bearer check. */
function bearerOk(header: string | undefined, token: string): boolean {
  const prefix = "Bearer ";
  if (!header || !header.startsWith(prefix)) return false;
  const a = Buffer.from(header.slice(prefix.length));
  const b = Buffer.from(token);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Reject a cap that cannot bound anything, at construction rather than per request.
 * `NaN` is the reason this is not just a `< 0` check: every comparison against it is
 * false, so `bodyLimit` would pass each request through and the cap would be off with
 * nothing to show for it. Python's `DispatchServer` raises on a negative value only;
 * rejecting non-integers here is a deliberate difference, since the failure it catches
 * has no Python equivalent.
 */
function validateMaxBodyBytes(maxBodyBytes: number): number {
  if (!Number.isInteger(maxBodyBytes) || maxBodyBytes < 0) {
    throw new Error(
      `maxBodyBytes must be a nonnegative integer, received ${maxBodyBytes}.`,
    );
  }
  return maxBodyBytes;
}

function headerRecord(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

/** Body -> positional args: a JSON array is used as-is; any other value is one arg. */
function toArgs(text: string): unknown[] {
  if (!text) return [{}];
  const parsed: unknown = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

/**
 * Build the dispatch HTTP app: a generic bearer-authed task dispatcher plus any
 * registered signed-webhook adapters. Returns a Hono app; serve it with
 * `serveDispatchServer` or your own `@hono/node-server` call.
 */
export function createDispatchServer(options: DispatchServerOptions = {}): Hono {
  const slug = options.workflowSlug ?? process.env.WORKFLOW_SLUG;
  const token = options.token ?? process.env.DISPATCH_TOKEN;
  const waitTimeoutMs = options.waitTimeoutMs ?? 25_000;
  const maxBodyBytes = validateMaxBodyBytes(options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES);
  const webhooks = options.webhooks ?? {};
  const dispatcher = options.dispatcher ?? renderDispatcher({ slug: slug ?? "" });

  const app = new Hono();

  // Cap the body before any handler reads it: the webhook route buffers raw bytes
  // before `adapter.verify` has authenticated them. App-level rather than per-route
  // because Hono applies `app.use` to routes registered after it, so this also
  // covers routes the caller mounts on the returned app, and unrouted paths, which
  // answer 413 instead of 404. `bodyLimit` trusts `content-length` where the helper
  // it replaced counted every byte; ADR-0031 records why that holds here.
  app.use(
    "*",
    bodyLimit({
      maxSize: maxBodyBytes,
      onError: (c) => c.json({ error: "payload too large" }, 413),
    }),
  );

  app.get("/healthz", (c) => c.text("ok"));

  // Generic on-demand dispatcher.
  app.post("/tasks/:task", async (c) => {
    if (!token || !bearerOk(c.req.header("authorization"), token)) {
      return c.json({ error: "unauthorized" }, 401);
    }
    if (!slug) return c.json({ error: "WORKFLOW_SLUG not configured" }, 500);

    const task = c.req.param("task");
    const raw = await c.req.text();
    let args: unknown[];
    try {
      args = toArgs(raw);
    } catch {
      return c.json({ error: "invalid JSON body" }, 400);
    }

    const wait = c.req.query("wait");
    try {
      if (wait === "1" || wait === "true") {
        const r = await dispatcher.run(task, args, waitTimeoutMs);
        return r.timedOut
          ? c.json({ runId: r.runId, status: "running" }, 202)
          : c.json({ runId: r.runId, status: r.status, results: r.results }, 200);
      }
      const r = await dispatcher.start(task, args);
      return c.json({ runId: r.runId }, 202);
    } catch (err) {
      return c.json({ error: "dispatch failed", detail: errorMessage(err) }, 502);
    }
  });

  // Signed inbound webhooks — always async (providers expect a fast 2xx).
  for (const [name, adapter] of Object.entries(webhooks)) {
    app.post(`/webhooks/${name}`, async (c) => {
      if (!slug) return c.json({ error: "WORKFLOW_SLUG not configured" }, 500);

      const rawBody = await c.req.text();
      const headers = headerRecord(c.req.raw.headers);
      if (!adapter.verify({ headers, rawBody })) {
        return c.json({ error: "invalid signature" }, 401);
      }

      let body: unknown;
      try {
        body = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        return c.json({ error: "invalid JSON body" }, 400);
      }

      const mapped = adapter.map({ headers, body });
      if (!mapped) return c.body(null, 204); // event ignored

      try {
        const r = await dispatcher.start(mapped.task, mapped.args);
        return c.json({ runId: r.runId }, 202);
      } catch (err) {
        return c.json({ error: "dispatch failed", detail: errorMessage(err) }, 502);
      }
    });
  }

  return app;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Convenience: build the app and serve it on `port` (defaults to $PORT, then
 * 3000). @hono/node-server binds all interfaces, which is what a Render web
 * service needs. Returns the Hono app.
 */
export function serveDispatchServer(
  options: DispatchServerOptions & { port?: number } = {},
): Hono {
  const app = createDispatchServer(options);
  const port = options.port ?? Number(process.env.PORT ?? 3000);
  serve({ fetch: app.fetch, port });
  return app;
}
