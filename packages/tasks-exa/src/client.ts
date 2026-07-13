import { Exa } from "exa-js";
import type {
  AgentGrounding,
  AgentPendingState,
  AgentResult,
  AgentStatus,
  AnswerInput,
  AnswerResult,
  CancelAgentResult,
  CancelWebsetResult,
  ContentsResult,
  CreateWebsetInput,
  CreateWebsetMonitorInput,
  DeleteWebsetResult,
  ExaDocument,
  GetContentsInput,
  JsonObject,
  JsonValue,
  ListWebsetItemsInput,
  SearchInput,
  SearchResult,
  StartAgentInput,
  AgentRunRef,
  WebsetDTO,
  WebsetItem,
  WebsetItemsPage,
  WebsetMonitorDTO,
  WebsetStatus,
} from "./types.js";

/**
 * The slice of Exa the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps `exa-js`. Only
 * JSON DTOs cross this boundary — no `exa-js` type escapes (ADR-0003).
 */
export interface ExaPort {
  search(input: SearchInput): Promise<SearchResult>;
  getContents(input: GetContentsInput): Promise<ContentsResult>;
  answer(input: AnswerInput): Promise<AnswerResult>;
  startAgent(input: StartAgentInput): Promise<AgentRunRef>;
  getAgent(
    runId: string,
    maxOutputBytes: number,
  ): Promise<
    | AgentPendingState
    | { runId: string; status: "failed" | "cancelled"; error: string }
    | AgentResult
  >;
  cancelAgent(runId: string): Promise<CancelAgentResult>;
  createWebset(input: CreateWebsetInput): Promise<WebsetDTO>;
  getWebset(websetId: string): Promise<WebsetDTO>;
  cancelWebset(websetId: string): Promise<CancelWebsetResult>;
  listWebsetItems(input: ListWebsetItemsInput): Promise<WebsetItemsPage>;
  createWebsetMonitor(input: CreateWebsetMonitorInput): Promise<WebsetMonitorDTO>;
  deleteWebset(websetId: string): Promise<DeleteWebsetResult>;
}

export interface ExaDeps {
  exa: ExaPort;
}

/** Factory seam so tests inject a structural fake instead of constructing `Exa`. */
export interface ExaSdkFactory {
  create(apiKey: string): ExaSdk;
}

export interface ExaSdkPortOptions {
  env?: NodeJS.ProcessEnv;
  sdkFactory?: ExaSdkFactory;
}

// --- Structural SDK seam --------------------------------------------------
//
// `ExaSdk` names only the exact `exa-js` methods this port calls, described by
// package-local shapes rather than the SDK's generic/overloaded types. This
// keeps the injected test fake trivial and stops any `exa-js` type from leaking
// out of `client.ts`. Deliberately absent: every convenience waiter
// (`agent.runs.pollUntilFinished`, `agent.runs.createAndWait`,
// `websets.waitUntilIdle`) — durable retries own the waiting, so the port must
// never poll internally.

interface ExaSdkSearchResult {
  id: string;
  url: string;
  title?: string | null;
  publishedDate?: string | null;
  author?: string | null;
  text?: string;
  highlights?: string[];
  summary?: string;
}
interface ExaSdkCost {
  total?: number | null;
}
interface ExaSdkSearchResponse {
  requestId: string;
  results: ExaSdkSearchResult[];
  resolvedSearchType?: string;
  costDollars?: ExaSdkCost | null;
  statuses?: Array<{
    id: string;
    status: string;
    error?: { tag?: string; httpStatusCode?: number | null };
  }>;
}
interface ExaSdkAnswerResponse {
  requestId?: string;
  answer: unknown;
  citations: ExaSdkSearchResult[];
  costDollars?: ExaSdkCost | null;
}
interface ExaSdkAgentGrounding {
  field: string;
  citations: Array<{ url: string; title?: string | null }>;
  confidence?: string | null;
}
interface ExaSdkAgentRun {
  id: string;
  status: string;
  output?: {
    text?: string | null;
    structured?: unknown;
    grounding?: ExaSdkAgentGrounding[] | null;
  } | null;
  costDollars?: ExaSdkCost | null;
  error?: { message?: string } | null;
}
interface ExaSdkWebset {
  id: string;
  externalId?: string | null;
  status: string;
  title?: string | null;
  dashboardUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}
interface ExaSdkWebsetItem {
  id: string;
  websetId: string;
  properties?: Record<string, unknown> | null;
  enrichments?: unknown;
  createdAt: string;
  updatedAt: string;
}
interface ExaSdkWebsetItemsPage {
  data: ExaSdkWebsetItem[];
  hasMore: boolean;
  nextCursor: string | null;
}
interface ExaSdkMonitor {
  id: string;
  websetId: string;
  status: string;
  cadence: { cron: string; timezone: string };
  nextRunAt?: string | null;
}

export interface ExaSdk {
  search(query: string, options?: Record<string, unknown>): Promise<ExaSdkSearchResponse>;
  getContents(
    urls: string[],
    options?: Record<string, unknown>,
  ): Promise<ExaSdkSearchResponse>;
  answer(query: string, options?: Record<string, unknown>): Promise<ExaSdkAnswerResponse>;
  agent: {
    runs: {
      create(params: Record<string, unknown>): Promise<ExaSdkAgentRun>;
      get(runId: string): Promise<ExaSdkAgentRun>;
      cancel(runId: string): Promise<ExaSdkAgentRun>;
    };
  };
  websets: {
    create(params: Record<string, unknown>): Promise<ExaSdkWebset>;
    get(id: string): Promise<ExaSdkWebset>;
    cancel(id: string): Promise<ExaSdkWebset>;
    delete(id: string): Promise<ExaSdkWebset>;
    items: {
      list(
        websetId: string,
        params?: { cursor?: string; limit?: number },
      ): Promise<ExaSdkWebsetItemsPage>;
    };
    monitors: {
      create(params: Record<string, unknown>): Promise<ExaSdkMonitor>;
    };
  };
}

// --- JSON + mapping helpers ----------------------------------------------

/** Recursively coerce an arbitrary SDK value into a JSON-serializable value. */
export function toJson(value: unknown): JsonValue {
  if (value === null || value === undefined) return null;
  const t = typeof value;
  if (t === "string" || t === "boolean") return value as JsonValue;
  if (t === "number") return Number.isFinite(value as number) ? (value as number) : null;
  if (Array.isArray(value)) return value.map(toJson);
  if (t === "object") {
    const out: JsonObject = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = toJson(v);
    }
    return out;
  }
  return null;
}

/** Coerce a value into a JSON object (arrays and non-objects collapse to `{}`). */
function asJsonObject(value: unknown): JsonObject {
  const json = toJson(value);
  return json !== null && typeof json === "object" && !Array.isArray(json) ? json : {};
}

/**
 * Webset item enrichments arrive as an array; key each entry by its `id` (or
 * index) so the JSON object DTO preserves every result rather than dropping the
 * array on the floor.
 */
function enrichmentsToObject(value: unknown): JsonObject {
  if (Array.isArray(value)) {
    const out: JsonObject = {};
    value.forEach((entry, i) => {
      const id =
        entry && typeof entry === "object" && typeof (entry as { id?: unknown }).id === "string"
          ? (entry as { id: string }).id
          : String(i);
      out[id] = toJson(entry);
    });
    return out;
  }
  return asJsonObject(value);
}

/** Flatten a `costDollars` breakdown to its single total, or `null`. */
function costTotal(cost: ExaSdkCost | null | undefined): number | null {
  const total = cost?.total;
  return typeof total === "number" ? total : null;
}

/** Map an SDK search/contents result into our JSON document DTO. */
function toExaDocument(r: ExaSdkSearchResult): ExaDocument {
  const doc: ExaDocument = {
    id: r.id,
    url: r.url,
    title: r.title ?? "",
    publishedDate: r.publishedDate ?? null,
    author: r.author ?? null,
  };
  if (r.text !== undefined) doc.text = r.text;
  if (r.highlights !== undefined) doc.highlights = r.highlights;
  if (r.summary !== undefined) doc.summary = r.summary;
  return doc;
}

/** Total the text/highlights/summary characters across a set of documents. */
function documentChars(docs: ExaDocument[]): number {
  let n = 0;
  for (const d of docs) {
    if (d.text) n += d.text.length;
    if (d.highlights) for (const h of d.highlights) n += h.length;
    if (d.summary) n += d.summary.length;
  }
  return n;
}

/** Reject an oversized document set with corrective guidance before it is returned. */
function enforceContentChars(
  docs: ExaDocument[],
  limit: number,
  op: string,
  hint: string,
): void {
  const chars = documentChars(docs);
  if (chars > limit) {
    throw new Error(
      `${op} returned ${chars} content characters, over the maxContentChars limit of ${limit}. ${hint}`,
    );
  }
}

/** Reject an oversized JSON payload (measured in UTF-8 bytes) before it is returned. */
function enforceOutputBytes(value: unknown, limit: number, op: string, hint: string): void {
  const bytes = Buffer.byteLength(JSON.stringify(value), "utf8");
  if (bytes > limit) {
    throw new Error(
      `${op} returned ${bytes} bytes, over the maxOutputBytes limit of ${limit}. ${hint}`,
    );
  }
}

function normalizeAgentStatus(status: string): AgentStatus {
  switch (status) {
    case "queued":
    case "running":
    case "completed":
    case "failed":
    case "cancelled":
      return status;
    default:
      return "queued";
  }
}

function normalizeWebsetStatus(status: string): WebsetStatus {
  switch (status) {
    case "idle":
    case "pending":
    case "running":
    case "paused":
      return status;
    default:
      return "pending";
  }
}

function normalizeConfidence(c: string | null | undefined): "low" | "medium" | "high" | null {
  return c === "low" || c === "medium" || c === "high" ? c : null;
}

function agentError(run: ExaSdkAgentRun): string {
  const message = run.error?.message;
  return typeof message === "string" && message.length > 0
    ? message
    : `Exa agent run ${run.id} ended with status ${run.status}.`;
}

function toWebsetDTO(ws: ExaSdkWebset): WebsetDTO {
  return {
    id: ws.id,
    externalId: ws.externalId ?? "",
    status: normalizeWebsetStatus(ws.status),
    title: ws.title ?? null,
    dashboardUrl: ws.dashboardUrl ?? null,
    createdAt: ws.createdAt,
    updatedAt: ws.updatedAt,
  };
}

/** Pull a human title out of a Webset item's typed properties union. */
function itemTitle(props: Record<string, unknown> | null | undefined): string {
  if (!props) return "";
  const p = props as {
    company?: { name?: string | null };
    article?: { title?: string | null };
    custom?: { title?: string | null };
    title?: string | null;
  };
  return p.company?.name ?? p.article?.title ?? p.custom?.title ?? p.title ?? "";
}

function toWebsetItem(item: ExaSdkWebsetItem): WebsetItem {
  const url =
    item.properties && typeof item.properties.url === "string" ? item.properties.url : "";
  return {
    id: item.id,
    websetId: item.websetId,
    url,
    title: itemTitle(item.properties),
    entity: asJsonObject(item.properties ?? {}),
    enrichments: enrichmentsToObject(item.enrichments),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function toMonitorDTO(m: ExaSdkMonitor): WebsetMonitorDTO {
  return {
    id: m.id,
    websetId: m.websetId,
    status: m.status === "disabled" ? "disabled" : "enabled",
    cron: m.cadence.cron,
    timezone: m.cadence.timezone,
    nextRunAt: m.nextRunAt ?? null,
  };
}

// --- Error classification -------------------------------------------------
//
// `exa-js` throws `ExaError` with a numeric `statusCode`. A duplicate
// `createWebset` (same `externalId`) surfaces as `409`; a repeated cancel/delete
// against an already-terminal or missing resource surfaces as `404`/`409`.

function errorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object") {
    const e = err as { statusCode?: unknown; status?: unknown };
    if (typeof e.statusCode === "number") return e.statusCode;
    if (typeof e.status === "number") return e.status;
  }
  return undefined;
}

function isDuplicateWebset(err: unknown): boolean {
  return errorStatus(err) === 409;
}

function isAlreadyTerminalOrMissing(err: unknown): boolean {
  const status = errorStatus(err);
  return status === 404 || status === 409;
}

// --- Default SDK-backed port ---------------------------------------------

/** Default factory: constructs the real `exa-js` client lazily on first use. */
const defaultSdkFactory: ExaSdkFactory = {
  create(apiKey) {
    // The real `Exa` satisfies the methods `ExaSdk` names; its generic
    // overloads don't line up structurally, so we assert the seam here — the
    // one place the concrete SDK meets the port.
    return new Exa(apiKey) as unknown as ExaSdk;
  },
};

/**
 * Default Exa port backed by `exa-js`. `EXA_API_KEY` is read lazily on the first
 * port call (never at import), so pulling in the package for one task doesn't
 * require the key up front (ADR-0007).
 */
export function exaSdkPort(options: ExaSdkPortOptions = {}): ExaPort {
  const env = options.env ?? process.env;
  const factory = options.sdkFactory ?? defaultSdkFactory;
  let sdk: ExaSdk | undefined;
  const getSdk = (): ExaSdk => {
    if (!sdk) {
      const apiKey = env.EXA_API_KEY;
      if (!apiKey) {
        throw new Error(
          "EXA_API_KEY is not set. Exa tasks read it lazily on first use; set it in the environment.",
        );
      }
      sdk = factory.create(apiKey);
    }
    return sdk;
  };

  return {
    async search(input) {
      const options: Record<string, unknown> = { numResults: input.numResults };
      if (input.type) options.type = input.type;
      if (input.includeDomains) options.includeDomains = input.includeDomains;
      if (input.excludeDomains) options.excludeDomains = input.excludeDomains;
      if (input.startPublishedDate) options.startPublishedDate = input.startPublishedDate;
      if (input.endPublishedDate) options.endPublishedDate = input.endPublishedDate;
      if (input.contents) options.contents = input.contents;
      const res = await getSdk().search(input.query, options);
      const results = res.results.map(toExaDocument);
      enforceContentChars(
        results,
        input.maxContentChars,
        "exa.search",
        "Reduce numResults or maxContentChars.",
      );
      return {
        requestId: res.requestId,
        searchType: res.resolvedSearchType ?? input.type ?? "auto",
        results,
        costDollars: costTotal(res.costDollars),
      };
    },

    async getContents(input) {
      const { urls, maxContentChars, ...contents } = input;
      const res = await getSdk().getContents(urls, contents as Record<string, unknown>);
      const results = res.results.map(toExaDocument);
      enforceContentChars(
        results,
        maxContentChars,
        "exa.getContents",
        "Request fewer URLs or reduce maxContentChars.",
      );
      const statuses = (res.statuses ?? []).map((s) => {
        const status: "success" | "error" = s.status === "error" ? "error" : "success";
        return s.error
          ? {
              id: s.id,
              status,
              error: { tag: s.error.tag ?? "", httpStatusCode: s.error.httpStatusCode ?? null },
            }
          : { id: s.id, status };
      });
      return {
        requestId: res.requestId,
        results,
        statuses,
        costDollars: costTotal(res.costDollars),
      };
    },

    async answer(input) {
      const res = await getSdk().answer(input.query, {
        text: input.includeCitationText ?? false,
      });
      const citations = res.citations.map(toExaDocument);
      enforceContentChars(
        citations,
        input.maxContentChars,
        "exa.answer",
        "Set includeCitationText to false or reduce maxContentChars.",
      );
      return {
        requestId: res.requestId ?? "",
        answer: toJson(res.answer),
        citations,
        costDollars: costTotal(res.costDollars),
      };
    },

    async startAgent(input) {
      const params: Record<string, unknown> = { query: input.query };
      if (input.outputSchema) params.outputSchema = input.outputSchema;
      if (input.effort) params.effort = input.effort;
      if (input.previousRunId) params.previousRunId = input.previousRunId;
      const run = await getSdk().agent.runs.create(params);
      return { runId: run.id, status: normalizeAgentStatus(run.status) };
    },

    async getAgent(runId, maxOutputBytes) {
      const run = await getSdk().agent.runs.get(runId);
      const status = normalizeAgentStatus(run.status);
      if (status === "queued" || status === "running") {
        return { runId: run.id, status };
      }
      if (status === "failed" || status === "cancelled") {
        return { runId: run.id, status, error: agentError(run) };
      }
      const grounding: AgentGrounding[] = (run.output?.grounding ?? []).map((g) => ({
        field: g.field,
        citations: g.citations.map((c) => ({ url: c.url, title: c.title ?? "" })),
        confidence: normalizeConfidence(g.confidence),
      }));
      const result: AgentResult = {
        runId: run.id,
        status: "completed",
        text: run.output?.text ?? null,
        structured: run.output?.structured !== undefined ? toJson(run.output.structured) : null,
        grounding,
        costDollars: costTotal(run.costDollars),
      };
      enforceOutputBytes(
        result,
        maxOutputBytes,
        "exa.awaitAgent",
        "Narrow the agent output schema or raise maxOutputBytes.",
      );
      return result;
    },

    async cancelAgent(runId) {
      try {
        await getSdk().agent.runs.cancel(runId);
      } catch (err) {
        if (!isAlreadyTerminalOrMissing(err)) throw err;
      }
      return { runId, status: "cancelled" };
    },

    async createWebset(input) {
      const params: Record<string, unknown> = {
        externalId: input.externalId,
        search: {
          query: input.query,
          count: input.count,
          ...(input.criteria ? { criteria: input.criteria } : {}),
          ...(input.entity ? { entity: input.entity } : {}),
        },
        ...(input.enrichments ? { enrichments: input.enrichments } : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      };
      try {
        const ws = await getSdk().websets.create(params);
        return toWebsetDTO(ws);
      } catch (err) {
        // A duplicate create (same externalId) is recoverable: read it back so
        // the idempotent-write retry converges instead of failing (ADR-0005).
        if (isDuplicateWebset(err)) {
          const ws = await getSdk().websets.get(input.externalId);
          return toWebsetDTO(ws);
        }
        throw err;
      }
    },

    async getWebset(websetId) {
      const ws = await getSdk().websets.get(websetId);
      return toWebsetDTO(ws);
    },

    async cancelWebset(websetId) {
      try {
        await getSdk().websets.cancel(websetId);
      } catch (err) {
        if (!isAlreadyTerminalOrMissing(err)) throw err;
      }
      return { websetId, status: "idle" };
    },

    async listWebsetItems(input) {
      const page = await getSdk().websets.items.list(input.websetId, {
        ...(input.cursor ? { cursor: input.cursor } : {}),
        limit: input.limit,
      });
      const result: WebsetItemsPage = {
        items: page.data.map(toWebsetItem),
        nextCursor: page.nextCursor ?? null,
        hasMore: page.hasMore,
      };
      enforceOutputBytes(
        result,
        input.maxOutputBytes,
        "exa.listWebsetItems",
        "Reduce limit or raise maxOutputBytes.",
      );
      return result;
    },

    async createWebsetMonitor(input) {
      const monitor = await getSdk().websets.monitors.create({
        websetId: input.websetId,
        cadence: {
          cron: input.cron,
          ...(input.timezone ? { timezone: input.timezone } : {}),
        },
        behavior: {
          type: "search",
          config: {
            behavior: input.behavior ?? "append",
            count: input.count,
            query: input.query,
          },
        },
      });
      return toMonitorDTO(monitor);
    },

    async deleteWebset(websetId) {
      try {
        await getSdk().websets.delete(websetId);
      } catch (err) {
        if (!isAlreadyTerminalOrMissing(err)) throw err;
      }
      return { websetId, deleted: true };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: ExaDeps = { exa: exaSdkPort() };
