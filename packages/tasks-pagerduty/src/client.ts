import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  EventResult,
  Incident,
  OnCall,
  Severity,
} from "./types.js";

export type { FetchLike };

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
  listIncidents(filter: {
    statuses?: string[];
    urgency?: string;
    limit?: number;
  }): Promise<Incident[]>;
  getIncident(incidentId: string): Promise<Incident>;
  assignIncident(incidentId: string, assigneeId: string): Promise<Incident>;
  listOnCall(filter: {
    scheduleIds?: string[];
    limit?: number;
  }): Promise<OnCall[]>;
  snooze(incidentId: string, duration: number): Promise<Incident>;
}

export interface PagerDutyDeps {
  pagerduty: PagerDutyPort;
}

const EVENTS_BASE = "https://events.pagerduty.com";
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
        "PAGERDUTY_API_TOKEN is required for the REST tasks " +
          "(pagerduty.addNote, listIncidents, getIncident, assignIncident, listOnCall, snooze).",
      );
    }
    return t;
  };

  // PagerDuty requires a `From` header (an account user's email) on REST writes
  // that act on a user's behalf — here assignIncident and snooze. Read lazily so
  // the read tasks don't require it (ADR-0007).
  const fromEmail = (): string => {
    const e = env.PAGERDUTY_FROM_EMAIL;
    if (!e) {
      throw new Error(
        "PAGERDUTY_FROM_EMAIL is required for REST write tasks " +
          "(pagerduty.assignIncident, snooze) — it is sent as the `From` header.",
      );
    }
    return e;
  };

  // Two clients: the Events API v2 endpoint is unauthenticated (the routing key
  // travels in the body), while the REST API needs a token + versioned accept.
  const events = createHttpClient({
    baseUrl: EVENTS_BASE,
    label: "PagerDuty Events",
    fetchImpl: opts.fetchImpl,
  });
  const rest = createHttpClient({
    baseUrl: REST_BASE,
    auth: () => ({
      accept: "application/vnd.pagerduty+json;version=2",
      authorization: `Token token=${apiToken()}`,
    }),
    label: "PagerDuty REST",
    fetchImpl: opts.fetchImpl,
  });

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
      const data = await events.call("/v2/enqueue", { method: "POST", body });
      return {
        dedupKey: data?.dedup_key ?? payload.dedupKey ?? "",
        status: data?.status ?? "",
      };
    },
    async addNote(incidentId, note) {
      const data = await rest.call(`/incidents/${incidentId}/notes`, {
        method: "POST",
        body: { note: { content: note } },
      });
      return { noteId: data?.note?.id ?? "" };
    },
    async listIncidents(filter) {
      const params = new URLSearchParams();
      for (const s of filter.statuses ?? []) params.append("statuses[]", s);
      if (filter.urgency !== undefined) params.append("urgencies[]", filter.urgency);
      if (filter.limit !== undefined) params.set("limit", String(filter.limit));
      const qs = params.toString();
      const data = await rest.call(`/incidents${qs ? `?${qs}` : ""}`);
      return (data?.incidents ?? []).map(toIncident);
    },
    async getIncident(incidentId) {
      const data = await rest.call(`/incidents/${incidentId}`);
      return toIncident(data?.incident);
    },
    async assignIncident(incidentId, assigneeId) {
      const data = await rest.call(`/incidents/${incidentId}`, {
        method: "PUT",
        headers: { From: fromEmail() },
        body: {
          incident: {
            type: "incident_reference",
            assignments: [
              { assignee: { id: assigneeId, type: "user_reference" } },
            ],
          },
        },
      });
      return toIncident(data?.incident);
    },
    async listOnCall(filter) {
      const params = new URLSearchParams();
      for (const id of filter.scheduleIds ?? []) params.append("schedule_ids[]", id);
      if (filter.limit !== undefined) params.set("limit", String(filter.limit));
      const qs = params.toString();
      const data = await rest.call(`/oncalls${qs ? `?${qs}` : ""}`);
      return (data?.oncalls ?? []).map(toOnCall);
    },
    async snooze(incidentId, duration) {
      const data = await rest.call(`/incidents/${incidentId}/snooze`, {
        method: "POST",
        headers: { From: fromEmail() },
        body: { duration },
      });
      return toIncident(data?.incident);
    },
  };
}

/** Map a raw REST incident payload to the JSON-serializable {@link Incident} DTO. */
function toIncident(raw: any): Incident {
  return {
    id: raw?.id ?? "",
    title: raw?.title ?? "",
    status: raw?.status ?? "",
    urgency: raw?.urgency ?? "",
    createdAt: raw?.created_at ?? "",
    htmlUrl: raw?.html_url ?? "",
  };
}

/** Map a raw REST `/oncalls` entry to the JSON-serializable {@link OnCall} DTO. */
function toOnCall(raw: any): OnCall {
  return {
    user: { id: raw?.user?.id ?? "", summary: raw?.user?.summary ?? "" },
    schedule: {
      id: raw?.schedule?.id ?? "",
      summary: raw?.schedule?.summary ?? "",
    },
    escalationLevel: raw?.escalation_level ?? 0,
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: PagerDutyDeps = { pagerduty: pagerDutyHttpPort() };
