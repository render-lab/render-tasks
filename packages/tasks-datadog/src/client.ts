import { createHttpClient, throwIfNotOk, type FetchLike } from "@render-lab/tasks-core";
import type {
  CreateIncidentInput,
  CreateIncidentTodoInput,
  DowntimeDTO,
  EventDTO,
  EventPage,
  IncidentDTO,
  IncidentStatus,
  IncidentTodoDTO,
  MonitorDTO,
  MonitorState,
  PostEventInput,
  ScheduleDowntimeInput,
  SearchEventsInput,
  SearchMonitorsInput,
  UpdateIncidentInput,
  UpdateIncidentTodoInput,
} from "./types.js";

export type { FetchLike };

/**
 * The slice of the Datadog REST API the tasks need. Impls depend on this port
 * so they can be unit-tested with a fake; the default implementation calls
 * Datadog directly over `fetch` (ADR-0005 — the vendor SDK's own
 * retry/poll/paginate would hide durable-task-visible attempts). Every method
 * returns a JSON-serializable DTO — never a raw Datadog API response.
 *
 * `cancelDowntime` resolves to `"canceled"` for a successful delete and
 * `"absent"` when Datadog reports the downtime is already gone (404); the
 * wrapper maps both to a settled cancellation so a retried delete converges.
 */
export interface DatadogPort {
  searchMonitors(input: SearchMonitorsInput): Promise<MonitorDTO[]>;
  getMonitor(monitorId: number): Promise<MonitorDTO>;
  createIncident(input: CreateIncidentInput): Promise<IncidentDTO>;
  getIncident(incidentId: string): Promise<IncidentDTO>;
  updateIncident(input: UpdateIncidentInput): Promise<IncidentDTO>;
  createIncidentTodo(input: CreateIncidentTodoInput): Promise<IncidentTodoDTO>;
  updateIncidentTodo(input: UpdateIncidentTodoInput): Promise<IncidentTodoDTO>;
  scheduleDowntime(input: ScheduleDowntimeInput): Promise<DowntimeDTO>;
  cancelDowntime(downtimeId: string): Promise<"canceled" | "absent">;
  postEvent(input: PostEventInput): Promise<EventDTO>;
  searchEvents(input: SearchEventsInput): Promise<EventPage>;
}

export interface DatadogDeps {
  datadog: DatadogPort;
}

export interface DatadogHttpPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

const MONITOR_STATES: readonly MonitorState[] = [
  "Alert",
  "Warn",
  "No Data",
  "OK",
  "Unknown",
];

function toMonitorState(raw: unknown): MonitorState {
  return typeof raw === "string" && (MONITOR_STATES as readonly string[]).includes(raw)
    ? (raw as MonitorState)
    : "Unknown";
}

/** Map a v1 monitor (search item uses `status`, single-get uses `overall_state`). */
function toMonitor(raw: any): MonitorDTO {
  const id = typeof raw?.id === "number" ? raw.id : Number(raw?.id ?? 0);
  return {
    id: Number.isFinite(id) ? id : 0,
    name: raw?.name ?? "",
    type: raw?.type ?? "",
    overallState: toMonitorState(raw?.overall_state ?? raw?.status),
    message: raw?.message ?? "",
    query: raw?.query ?? "",
    tags: Array.isArray(raw?.tags) ? raw.tags : [],
  };
}

const INCIDENT_STATUSES: readonly IncidentStatus[] = [
  "active",
  "stable",
  "resolved",
  "unknown",
];

function toIncidentStatus(raw: unknown): IncidentStatus {
  return typeof raw === "string" && (INCIDENT_STATUSES as readonly string[]).includes(raw)
    ? (raw as IncidentStatus)
    : "unknown";
}

/** Map a v2 JSON:API incident `data` node into the DTO. */
function toIncident(raw: any): IncidentDTO {
  const attributes = raw?.attributes ?? {};
  const fields = attributes.fields ?? {};
  return {
    id: raw?.id ?? "",
    title: attributes.title ?? "",
    customerImpactScope: attributes.customer_impact_scope ?? null,
    severity: fields.severity?.value ?? attributes.severity ?? null,
    status: toIncidentStatus(fields.state?.value ?? attributes.state ?? attributes.status),
    createdAt: attributes.created ?? attributes.created_at ?? null,
    modifiedAt: attributes.modified ?? attributes.modified_at ?? null,
  };
}

/** Map a v2 JSON:API incident-todo `data` node into the DTO. */
function toIncidentTodo(raw: any, incidentId: string): IncidentTodoDTO {
  const attributes = raw?.attributes ?? {};
  return {
    id: raw?.id ?? "",
    incidentId,
    content: attributes.content ?? "",
    completed: attributes.completed === true,
    dueDate: attributes.due_date ?? null,
    assignees: Array.isArray(attributes.assignees) ? attributes.assignees : [],
  };
}

/** Map a v2 JSON:API downtime `data` node into the DTO. */
function toDowntime(raw: any): DowntimeDTO {
  const attributes = raw?.attributes ?? {};
  const scope = attributes.scope;
  return {
    id: raw?.id ?? "",
    scope: Array.isArray(scope) ? scope.join(" ") : (scope ?? ""),
    monitorId:
      typeof attributes.monitor_identifier?.monitor_id === "number"
        ? attributes.monitor_identifier.monitor_id
        : null,
    status: attributes.status ?? attributes.state ?? "",
    start: attributes.schedule?.start ?? null,
    end: attributes.schedule?.end ?? null,
    message: attributes.message ?? null,
  };
}

/** Coerce an epoch-ms number or an ISO string into an RFC 3339 string (or null). */
function toRfc3339(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  return null;
}

/** Map a v2 JSON:API event `data` node into the DTO. */
function toEvent(raw: any): EventDTO {
  const attributes = raw?.attributes ?? {};
  const inner = attributes.attributes ?? {};
  return {
    id: raw?.id ?? "",
    title: inner.title ?? attributes.title ?? "",
    text: inner.message ?? attributes.message ?? attributes.text ?? "",
    timestamp: toRfc3339(attributes.timestamp ?? inner.timestamp),
    tags: Array.isArray(attributes.tags) ? attributes.tags : [],
    url: inner.url ?? attributes.url ?? null,
    alertType: inner.status ?? attributes.status ?? null,
  };
}

/**
 * Default Datadog port backed by direct `fetch`.
 *
 * `DD_SITE` (default `datadoghq.com`) selects the region; the REST base is
 * `https://api.${site}` and event submission targets
 * `https://event-management-intake.${site}`. `DD_API_KEY` and `DD_APP_KEY`
 * are read lazily inside the auth callback (never at import, ADR-0007), so
 * constructing the port never throws — only the first call does. A non-2xx
 * response throws so the durable task retry fires (ADR-0005); there is no
 * vendor-side retry. Event-search cursors are followed for one requested page
 * only — this port never auto-drains unbounded pages.
 */
export function datadogFetchPort(opts: DatadogHttpPortOptions = {}): DatadogPort {
  const env = opts.env ?? process.env;
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);

  const site = (): string => env.DD_SITE ?? "datadoghq.com";

  const auth = (): Record<string, string> => {
    const apiKey = env.DD_API_KEY;
    const appKey = env.DD_APP_KEY;
    if (!apiKey) {
      throw new Error("DD_API_KEY is required for the datadog.* tasks.");
    }
    if (!appKey) {
      throw new Error("DD_APP_KEY is required for the datadog.* tasks.");
    }
    return { "DD-API-KEY": apiKey, "DD-APPLICATION-KEY": appKey };
  };

  const { call } = createHttpClient({
    baseUrl: () => `https://api.${site()}`,
    auth,
    label: "Datadog API",
    fetchImpl: doFetch,
  });

  // Event submission uses a separate intake host, not the REST base.
  const intake = createHttpClient({
    baseUrl: () => `https://event-management-intake.${site()}`,
    auth,
    label: "Datadog Events Intake",
    fetchImpl: doFetch,
  });

  return {
    async searchMonitors(input) {
      const params = new URLSearchParams();
      if (input.query !== undefined) params.set("query", input.query);
      if (input.page !== undefined) params.set("page", String(input.page));
      if (input.perPage !== undefined) params.set("per_page", String(input.perPage));
      const qs = params.toString();
      const data = await call(`/api/v1/monitor/search${qs ? `?${qs}` : ""}`);
      const monitors: any[] = Array.isArray(data?.monitors) ? data.monitors : [];
      return monitors.map(toMonitor);
    },

    async getMonitor(monitorId) {
      const data = await call(`/api/v1/monitor/${monitorId}`);
      return toMonitor(data);
    },

    async createIncident(input) {
      const attributes: Record<string, unknown> = { title: input.title };
      if (input.customerImpactScope !== undefined) {
        attributes.customer_impact_scope = input.customerImpactScope;
      }
      if (input.severity !== undefined) {
        attributes.fields = { severity: { type: "dropdown", value: input.severity } };
      }
      const data = await call("/api/v2/incidents", {
        method: "POST",
        body: { data: { type: "incidents", attributes } },
      });
      return toIncident(data?.data ?? {});
    },

    async getIncident(incidentId) {
      const data = await call(`/api/v2/incidents/${incidentId}`);
      return toIncident(data?.data ?? {});
    },

    async updateIncident(input) {
      const attributes: Record<string, unknown> = {};
      if (input.title !== undefined) attributes.title = input.title;
      if (input.customerImpactScope !== undefined) {
        attributes.customer_impact_scope = input.customerImpactScope;
      }
      const fields: Record<string, unknown> = {};
      if (input.severity !== undefined) {
        fields.severity = { type: "dropdown", value: input.severity };
      }
      if (input.status !== undefined) {
        fields.state = { type: "dropdown", value: input.status };
      }
      if (Object.keys(fields).length > 0) attributes.fields = fields;
      const data = await call(`/api/v2/incidents/${input.incidentId}`, {
        method: "PATCH",
        body: { data: { id: input.incidentId, type: "incidents", attributes } },
      });
      return toIncident(data?.data ?? {});
    },

    async createIncidentTodo(input) {
      const attributes: Record<string, unknown> = { content: input.content };
      if (input.dueDate !== undefined) attributes.due_date = input.dueDate;
      if (input.assignees !== undefined) attributes.assignees = input.assignees;
      const data = await call(
        `/api/v2/incidents/${input.incidentId}/relationships/todos`,
        { method: "POST", body: { data: { type: "incident_todos", attributes } } },
      );
      return toIncidentTodo(data?.data ?? {}, input.incidentId);
    },

    async updateIncidentTodo(input) {
      const attributes: Record<string, unknown> = {};
      if (input.content !== undefined) attributes.content = input.content;
      if (input.completed !== undefined) attributes.completed = input.completed;
      if (input.dueDate !== undefined) attributes.due_date = input.dueDate;
      if (input.assignees !== undefined) attributes.assignees = input.assignees;
      const data = await call(
        `/api/v2/incidents/${input.incidentId}/relationships/todos/${input.todoId}`,
        {
          method: "PATCH",
          body: { data: { id: input.todoId, type: "incident_todos", attributes } },
        },
      );
      return toIncidentTodo(data?.data ?? {}, input.incidentId);
    },

    async scheduleDowntime(input) {
      const attributes: Record<string, unknown> = { scope: input.scope };
      if (input.message !== undefined) attributes.message = input.message;
      if (input.monitorId !== undefined) {
        attributes.monitor_identifier = { monitor_id: input.monitorId };
      }
      if (input.timezone !== undefined) attributes.display_timezone = input.timezone;
      if (input.start !== undefined || input.end !== undefined) {
        attributes.schedule = {
          ...(input.start !== undefined ? { start: input.start } : {}),
          ...(input.end !== undefined ? { end: input.end } : {}),
        };
      }
      const data = await call("/api/v2/downtime", {
        method: "POST",
        body: { data: { type: "downtime", attributes } },
      });
      return toDowntime(data?.data ?? {});
    },

    async cancelDowntime(downtimeId) {
      const res = await doFetch(`https://api.${site()}/api/v2/downtime/${downtimeId}`, {
        method: "DELETE",
        headers: { "content-type": "application/json", ...auth() },
      });
      if (res.status === 404) {
        return "absent";
      }
      await throwIfNotOk(res, `Datadog API /api/v2/downtime/${downtimeId}`);
      return "canceled";
    },

    async postEvent(input) {
      const attributes: Record<string, unknown> = {
        title: input.title,
        category: "alert",
        message: input.text,
        attributes: {
          status: input.alertType ?? "info",
          ...(input.aggregationKey !== undefined
            ? { aggregation_key: input.aggregationKey }
            : {}),
        },
      };
      if (input.tags !== undefined) attributes.tags = input.tags;
      const data = await intake.call("/api/v2/events", {
        method: "POST",
        body: { data: { type: "event", attributes } },
      });
      const event = toEvent(data?.data ?? {});
      return {
        id: event.id,
        title: event.title || input.title,
        text: event.text || input.text,
        timestamp: event.timestamp,
        tags: event.tags.length > 0 ? event.tags : (input.tags ?? []),
        url: event.url,
        alertType: event.alertType ?? input.alertType ?? null,
      };
    },

    async searchEvents(input) {
      const filter: Record<string, unknown> = {};
      if (input.query !== undefined) filter.query = input.query;
      if (input.from !== undefined) filter.from = input.from;
      if (input.to !== undefined) filter.to = input.to;
      const page: Record<string, unknown> = {};
      if (input.limit !== undefined) page.limit = input.limit;
      if (input.cursor !== undefined) page.cursor = input.cursor;
      const body: Record<string, unknown> = { filter, sort: "-timestamp" };
      if (Object.keys(page).length > 0) body.page = page;
      const data = await call("/api/v2/events/search", { method: "POST", body });
      const items: any[] = Array.isArray(data?.data) ? data.data : [];
      return {
        events: items.map(toEvent),
        nextCursor: data?.meta?.page?.after ?? null,
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: DatadogDeps = { datadog: datadogFetchPort() };
