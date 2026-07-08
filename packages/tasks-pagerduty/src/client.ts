import type { EventResult, Severity } from "./types.js";

/** Fields the enqueue port needs to build an Events API v2 request. */
export interface EnqueuePayload {
  summary?: string;
  source?: string;
  severity?: Severity;
  dedupKey?: string;
  details?: { [k: string]: string };
}

/** The Events v2 event actions this package supports. */
export type EventAction = "trigger" | "acknowledge" | "resolve";

/**
 * The slice of PagerDuty the tasks need. Impls depend on this port so they can
 * be unit-tested with a fake; the default implementation calls PagerDuty over
 * `fetch` (Events API v2 + REST API).
 */
export interface PagerDutyPort {
  enqueue(action: EventAction, payload: EnqueuePayload): Promise<EventResult>;
  addNote(incidentId: string, note: string): Promise<{ noteId: string }>;
}

export interface PagerDutyDeps {
  pagerduty: PagerDutyPort;
}

/** Minimal fetch shape the port uses (keeps it unit-testable, no network). */
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

const EVENTS_URL = "https://events.pagerduty.com/v2/enqueue";
const REST_BASE = "https://api.pagerduty.com";

/**
 * Default PagerDuty port backed by `fetch`.
 *
 * Credentials are read lazily on first use (never at import), so pulling in the
 * package for the Events tasks does not require the REST token, and vice versa
 * (ADR-0007). A missing credential throws a clear, named error; a non-2xx
 * response throws so the durable task retry fires (ADR-0005).
 */
export function pagerDutyHttpPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): PagerDutyPort {
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const env = opts.env ?? process.env;

  const routingKey = (): string => {
    const k = env.PAGERDUTY_ROUTING_KEY;
    if (!k) {
      throw new Error(
        "PAGERDUTY_ROUTING_KEY is required for the Events API tasks " +
          "(pagerduty.trigger, acknowledge, resolve).",
      );
    }
    return k;
  };

  const apiToken = (): string => {
    const t = env.PAGERDUTY_API_TOKEN;
    if (!t) {
      throw new Error(
        "PAGERDUTY_API_TOKEN is required for the REST task (pagerduty.addNote).",
      );
    }
    return t;
  };

  return {
    async enqueue(action, payload) {
      const body: Record<string, unknown> = {
        routing_key: routingKey(),
        event_action: action,
      };
      if (payload.dedupKey) body.dedup_key = payload.dedupKey;
      if (action === "trigger") {
        body.payload = {
          summary: payload.summary,
          source: payload.source,
          severity: payload.severity ?? "error",
          ...(payload.details ? { custom_details: payload.details } : {}),
        };
      }
      const res = await doFetch(EVENTS_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(
          `PagerDuty Events ${action} failed: ${res.status} ${detail}`.trim(),
        );
      }
      const data = await res.json();
      return {
        dedupKey: data?.dedup_key ?? payload.dedupKey ?? "",
        status: data?.status ?? "",
      };
    },
    async addNote(incidentId, note) {
      const res = await doFetch(`${REST_BASE}/incidents/${incidentId}/notes`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/vnd.pagerduty+json;version=2",
          authorization: `Token token=${apiToken()}`,
        },
        body: JSON.stringify({ note: { content: note } }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(
          `PagerDuty addNote failed: ${res.status} ${detail}`.trim(),
        );
      }
      const data = await res.json();
      return { noteId: data?.note?.id ?? "" };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: PagerDutyDeps = { pagerduty: pagerDutyHttpPort() };
