// Public JSON-serializable DTOs for the Exa task pack.
//
// No `exa-js` type ever appears in a task signature (ADR-0003): the client maps
// SDK objects into these plain shapes and back. Every document-bearing input
// carries a REQUIRED output-limit field (`maxContentChars` / `maxOutputBytes`)
// so callers make their payload budget explicit and no result silently blows
// past the Render Workflows 4 MB task-boundary cap. The README's recommended
// values are `numResults: 10`, `maxContentChars: 200_000`, `limit: 20`, and
// `maxOutputBytes: 1_000_000`; task impls never insert those defaults.

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type ExaSearchType =
  | "auto"
  | "fast"
  | "deep-lite"
  | "deep"
  | "deep-reasoning"
  | "instant";

export interface ExaDocument {
  id: string;
  url: string;
  title: string;
  publishedDate: string | null;
  author: string | null;
  text?: string;
  highlights?: string[];
  summary?: string;
}

export interface ExaContentsOptions {
  text?: boolean | { maxCharacters: number };
  highlights?: boolean | { query?: string; numSentences?: number };
  summary?: boolean | { query?: string };
}

export interface SearchInput {
  query: string;
  type?: ExaSearchType;
  numResults: number;
  includeDomains?: string[];
  excludeDomains?: string[];
  startPublishedDate?: string;
  endPublishedDate?: string;
  contents?: ExaContentsOptions;
  maxContentChars: number;
}
export interface SearchResult {
  requestId: string;
  searchType: string;
  results: ExaDocument[];
  costDollars: number | null;
}

export interface GetContentsInput extends ExaContentsOptions {
  urls: string[];
  maxContentChars: number;
}
export interface ContentsResult {
  requestId: string;
  results: ExaDocument[];
  statuses: Array<{
    id: string;
    status: "success" | "error";
    error?: { tag: string; httpStatusCode: number | null };
  }>;
  costDollars: number | null;
}

export interface AnswerInput {
  query: string;
  includeCitationText?: boolean;
  maxContentChars: number;
}
export interface AnswerResult {
  requestId: string;
  answer: JsonValue;
  citations: ExaDocument[];
  costDollars: number | null;
}

export type AgentEffort = "minimal" | "low" | "medium" | "high" | "xhigh" | "auto";
export type AgentStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
export interface StartAgentInput {
  query: string;
  outputSchema?: JsonObject;
  effort?: AgentEffort;
  previousRunId?: string;
}
export interface AgentRunRef {
  runId: string;
  status: AgentStatus;
}
export interface AgentPendingState {
  runId: string;
  status: "queued" | "running";
}
export interface AwaitAgentInput {
  runId: string;
  maxOutputBytes: number;
}
export interface AgentGrounding {
  field: string;
  citations: Array<{ url: string; title: string }>;
  confidence: "low" | "medium" | "high" | null;
}
export interface AgentResult {
  runId: string;
  status: "completed";
  text: string | null;
  structured: JsonValue | null;
  grounding: AgentGrounding[];
  costDollars: number | null;
}
export interface CancelAgentInput {
  runId: string;
}
export interface CancelAgentResult {
  runId: string;
  status: "cancelled";
}

export interface WebsetCriterion {
  description: string;
}
export interface WebsetEnrichment {
  description: string;
  format: "text" | "number" | "date" | "boolean";
}
export interface CreateWebsetInput {
  externalId: string;
  query: string;
  count: number;
  criteria?: WebsetCriterion[];
  entity?: { type: string };
  enrichments?: WebsetEnrichment[];
  metadata?: Record<string, string>;
}
export type WebsetStatus = "idle" | "pending" | "running" | "paused";
export interface WebsetDTO {
  id: string;
  externalId: string;
  status: WebsetStatus;
  title: string | null;
  dashboardUrl: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface AwaitWebsetInput {
  websetId: string;
}
export interface CancelWebsetInput {
  websetId: string;
}
export interface CancelWebsetResult {
  websetId: string;
  status: "idle";
}
export interface WebsetItem {
  id: string;
  websetId: string;
  url: string;
  title: string;
  entity: JsonObject;
  enrichments: JsonObject;
  createdAt: string;
  updatedAt: string;
}
export interface ListWebsetItemsInput {
  websetId: string;
  cursor?: string;
  limit: number;
  maxOutputBytes: number;
}
export interface WebsetItemsPage {
  items: WebsetItem[];
  nextCursor: string | null;
  hasMore: boolean;
}
export interface CreateWebsetMonitorInput {
  websetId: string;
  cron: string;
  timezone?: string;
  query: string;
  count: number;
  behavior?: "append" | "override";
}
export interface WebsetMonitorDTO {
  id: string;
  websetId: string;
  status: "enabled" | "disabled";
  cron: string;
  timezone: string;
  nextRunAt: string | null;
}
export interface DeleteWebsetInput {
  websetId: string;
}
export interface DeleteWebsetResult {
  websetId: string;
  deleted: true;
}
