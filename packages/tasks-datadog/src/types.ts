// Public DTOs for the datadog.* tasks. Only JSON-serializable shapes cross a
// task boundary (ADR-0003): no Response, Headers, Date, Map, Set, bigint, or
// vendor client objects. Timestamps are RFC 3339 strings; absent values are
// `null` (never `undefined`) in outputs.

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type MonitorState = "Alert" | "Warn" | "No Data" | "OK" | "Unknown";
export interface MonitorDTO {
  id: number;
  name: string;
  type: string;
  overallState: MonitorState;
  message: string;
  query: string;
  tags: string[];
}
export interface SearchMonitorsInput { query?: string; page?: number; perPage?: number }
export interface GetMonitorInput { monitorId: number }
export interface AwaitMonitorRecoveryInput { monitorId: number }
export interface AwaitMonitorRecoveryResult {
  monitorId: number;
  state: "OK";
  recovered: true;
}

export type IncidentStatus = "active" | "stable" | "resolved" | "unknown";
export interface IncidentDTO {
  id: string;
  title: string;
  customerImpactScope: string | null;
  severity: string | null;
  status: IncidentStatus;
  createdAt: string | null;
  modifiedAt: string | null;
}
export interface CreateIncidentInput {
  title: string;
  customerImpactScope?: string;
  severity?: string;
}
export interface GetIncidentInput { incidentId: string }
export interface UpdateIncidentInput {
  incidentId: string;
  title?: string;
  customerImpactScope?: string;
  severity?: string;
  status?: Exclude<IncidentStatus, "unknown">;
}

export interface IncidentTodoDTO {
  id: string;
  incidentId: string;
  content: string;
  completed: boolean;
  dueDate: string | null;
  assignees: string[];
}
export interface CreateIncidentTodoInput {
  incidentId: string;
  content: string;
  dueDate?: string;
  assignees?: string[];
}
export interface UpdateIncidentTodoInput {
  incidentId: string;
  todoId: string;
  content?: string;
  completed?: boolean;
  dueDate?: string | null;
  assignees?: string[];
}

export interface DowntimeDTO {
  id: string;
  scope: string;
  monitorId: number | null;
  status: string;
  start: string | null;
  end: string | null;
  message: string | null;
}
export interface ScheduleDowntimeInput {
  scope: string;
  monitorId?: number;
  start?: string;
  end?: string;
  message?: string;
  timezone?: string;
}
export interface CancelDowntimeInput { downtimeId: string }
export interface CancelDowntimeResult { downtimeId: string; canceled: true }

export interface EventDTO {
  id: string;
  title: string;
  text: string;
  timestamp: string | null;
  tags: string[];
  url: string | null;
  alertType: string | null;
}
export interface PostEventInput {
  title: string;
  text: string;
  tags?: string[];
  alertType?: string;
  aggregationKey?: string;
}
export interface SearchEventsInput {
  query?: string;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}
export interface EventPage {
  events: EventDTO[];
  nextCursor: string | null;
}
