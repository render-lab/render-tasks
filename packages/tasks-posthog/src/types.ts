// JSON-serializable DTOs for the posthog.* tasks (ADR-0003). No PostHog API
// response shape crosses a task boundary directly — client.ts maps every raw
// ingestion/REST payload into one of these types. Nothing here is a `Response`,
// `Headers`, `Date`, `Map`, `Set`, `bigint`, or vendor client object.

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export interface CaptureInput {
  event: string;
  distinctId: string;
  properties?: JsonObject;
  timestamp?: string;
  eventId?: string;
}
export interface CaptureBatchInput {
  events: CaptureInput[];
}
export interface IngestionResult {
  accepted: true;
  eventCount: number;
}
export interface IdentifyInput {
  distinctId: string;
  properties: JsonObject;
  propertiesSetOnce?: JsonObject;
  eventId?: string;
}
export interface GroupIdentifyInput {
  groupType: string;
  groupKey: string;
  properties: JsonObject;
  eventId?: string;
}
export interface EvaluateFlagsInput {
  distinctId: string;
  groups?: Record<string, string>;
  personProperties?: JsonObject;
  groupProperties?: Record<string, JsonObject>;
}
export interface FlagEvaluationDTO {
  key: string;
  enabled: boolean;
  variant: string | boolean | null;
  reason: string | null;
}
export interface EvaluateFlagsResult {
  flags: FlagEvaluationDTO[];
}
export interface FeatureFlagDTO {
  id: number;
  key: string;
  name: string;
  active: boolean;
  filters: JsonObject;
  rolloutPercentage: number | null;
}
export interface CreateFeatureFlagInput {
  key: string;
  name: string;
  active?: boolean;
  filters?: JsonObject;
  rolloutPercentage?: number;
}
export interface UpdateFeatureFlagInput {
  flagId: number;
  name?: string;
  active?: boolean;
  filters?: JsonObject;
  rolloutPercentage?: number | null;
}
export interface RunQueryInput {
  query: JsonObject;
  clientQueryId: string;
  name?: string;
  maxResultBytes?: number;
}
export interface QueryRunDTO {
  queryId: string;
  complete: boolean;
  error: boolean;
  errorMessage: string | null;
}
export interface AwaitQueryInput {
  queryId: string;
  maxResultBytes?: number;
}
export interface QueryResultDTO extends QueryRunDTO {
  complete: true;
  results: JsonValue;
  byteCount: number;
}
export interface CreateExportInput {
  exportFormat: "csv" | "xlsx";
  insightId?: number;
  dashboardId?: number;
  query?: JsonObject;
}
export interface ExportRunDTO {
  exportId: string;
  status: "pending" | "running" | "completed" | "failed";
}
export interface AwaitExportInput {
  exportId: string;
}
export interface ExportResultDTO extends ExportRunDTO {
  status: "completed";
  downloadUrl: string;
}
export interface CreateAnnotationInput {
  content: string;
  dateMarker?: string;
  scope?: "project" | "organization";
  dashboardItemId?: number;
}
export interface AnnotationDTO {
  id: number;
  content: string;
  dateMarker: string;
  scope: string;
}
