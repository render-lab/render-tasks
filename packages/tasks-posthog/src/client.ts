import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  AnnotationDTO,
  CaptureBatchInput,
  CaptureInput,
  CreateAnnotationInput,
  CreateExportInput,
  CreateFeatureFlagInput,
  EvaluateFlagsInput,
  EvaluateFlagsResult,
  ExportRunDTO,
  FeatureFlagDTO,
  FlagEvaluationDTO,
  GroupIdentifyInput,
  IdentifyInput,
  JsonObject,
  JsonValue,
  QueryResultDTO,
  QueryRunDTO,
  RunQueryInput,
  UpdateFeatureFlagInput,
  AwaitQueryInput,
} from "./types.js";

export type { FetchLike };

const DEFAULT_HOST = "https://us.posthog.com";

/**
 * The slice of PostHog the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation calls PostHog directly
 * over `fetch` (ADR-0005 — a vendor SDK's own retry/poll would hide
 * durable-task-visible attempts). Every method returns a JSON-serializable DTO
 * — never a raw PostHog API response.
 *
 * Ingestion (`capture`, `captureBatch`, `identify`, `groupIdentify`) and flag
 * evaluation authenticate with the project API key carried in the request body;
 * management endpoints (flags, queries, exports, annotations) authenticate with
 * the personal API key in an `Authorization: Bearer` header.
 */
export interface PostHogPort {
  capture(input: CaptureInput): Promise<void>;
  captureBatch(input: CaptureBatchInput): Promise<void>;
  identify(input: IdentifyInput): Promise<void>;
  groupIdentify(input: GroupIdentifyInput): Promise<void>;
  evaluateFlags(input: EvaluateFlagsInput): Promise<EvaluateFlagsResult>;
  createFeatureFlag(input: CreateFeatureFlagInput): Promise<FeatureFlagDTO>;
  updateFeatureFlag(input: UpdateFeatureFlagInput): Promise<FeatureFlagDTO>;
  runQuery(input: RunQueryInput): Promise<QueryRunDTO>;
  getQuery(input: AwaitQueryInput): Promise<QueryResultDTO | QueryRunDTO>;
  createExport(input: CreateExportInput): Promise<ExportRunDTO>;
  getExport(exportId: string): Promise<ExportRunDTO & { downloadUrl?: string }>;
  createAnnotation(input: CreateAnnotationInput): Promise<AnnotationDTO>;
}

export interface PostHogDeps {
  posthog: PostHogPort;
}

export interface PostHogHttpPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

/** Drop `undefined` values so `JSON.stringify` never emits stray keys. */
function compact(obj: Record<string, unknown>): JsonObject {
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value as JsonValue;
  }
  return out;
}

/** Pull the async query status envelope out of either shape PostHog returns. */
function queryStatus(raw: any): any {
  return raw?.query_status ?? raw ?? {};
}

/** Map a PostHog feature flag payload to the DTO, hoisting a single rollout %. */
function toFeatureFlagDTO(raw: any): FeatureFlagDTO {
  const filters: JsonObject =
    raw?.filters && typeof raw.filters === "object" ? raw.filters : {};
  const groupRollout = Array.isArray((filters as any)?.groups)
    ? (filters as any).groups[0]?.rollout_percentage
    : undefined;
  const rollout =
    typeof raw?.rollout_percentage === "number"
      ? raw.rollout_percentage
      : typeof groupRollout === "number"
        ? groupRollout
        : null;
  return {
    id: typeof raw?.id === "number" ? raw.id : 0,
    key: raw?.key ?? "",
    name: raw?.name ?? "",
    active: raw?.active ?? false,
    filters,
    rolloutPercentage: rollout,
  };
}

/**
 * Build the write body for a feature flag create/patch. Explicit `filters` win;
 * otherwise a bare `rolloutPercentage` is expressed as a single 100%-condition
 * group at the given percentage so the value round-trips through PostHog.
 */
function flagWriteBody(input: {
  key?: string;
  name?: string;
  active?: boolean;
  filters?: JsonObject;
  rolloutPercentage?: number | null;
}): JsonObject {
  const body: Record<string, unknown> = {
    key: input.key,
    name: input.name,
    active: input.active,
  };
  if (input.filters !== undefined) {
    body.filters = input.filters;
  } else if (
    input.rolloutPercentage !== undefined &&
    input.rolloutPercentage !== null
  ) {
    body.filters = {
      groups: [{ properties: [], rollout_percentage: input.rolloutPercentage }],
    };
  }
  return compact(body);
}

/** Derive a coarse export status from a PostHog exported-asset payload. */
function toExportStatus(raw: any): ExportRunDTO["status"] {
  if (raw?.exception) return "failed";
  if (raw?.has_content === true) return "completed";
  return "running";
}

/**
 * Default PostHog port backed by direct `fetch`.
 *
 * `POSTHOG_HOST` (default `https://us.posthog.com`), `POSTHOG_PROJECT_API_KEY`,
 * `POSTHOG_PERSONAL_API_KEY`, and `POSTHOG_PROJECT_ID` are all read lazily
 * inside the closures below (never at import), so constructing the port never
 * throws — only the first call that needs a given credential does (ADR-0007).
 * A non-2xx response throws so the durable task retry fires (ADR-0005); there
 * are no vendor-side retries for raw `fetch`.
 */
export function posthogFetchPort(opts: PostHogHttpPortOptions = {}): PostHogPort {
  const env = opts.env ?? process.env;
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  // The export-content endpoint redirects to a presigned URL. We must follow
  // *only* the redirect to capture the final HTTPS URL and never load the file
  // bytes, which needs `redirect: "manual"` and response headers — a wider
  // surface than FetchLike models. This path is exercised only against the real
  // vendor (there is no Tier 1 client test), so the cast mirrors the same
  // `fetch as unknown as FetchLike` compromise used elsewhere.
  const redirectFetch = (opts.fetchImpl ?? fetch) as unknown as typeof fetch;

  const host = (): string =>
    (env.POSTHOG_HOST ?? DEFAULT_HOST).replace(/\/+$/, "");

  const projectApiKey = (): string => {
    const key = env.POSTHOG_PROJECT_API_KEY;
    if (!key) {
      throw new Error(
        "POSTHOG_PROJECT_API_KEY is required for posthog ingestion and flag evaluation.",
      );
    }
    return key;
  };

  const personalApiKey = (): string => {
    const key = env.POSTHOG_PERSONAL_API_KEY;
    if (!key) {
      throw new Error(
        "POSTHOG_PERSONAL_API_KEY is required for posthog flag, query, export, and annotation tasks.",
      );
    }
    return key;
  };

  const projectId = (): string => {
    const id = env.POSTHOG_PROJECT_ID;
    if (!id) {
      throw new Error(
        "POSTHOG_PROJECT_ID is required for posthog management endpoints.",
      );
    }
    return id;
  };

  const mgmtHeaders = (): Record<string, string> => ({
    authorization: `Bearer ${personalApiKey()}`,
  });

  const projectPath = (suffix: string): string =>
    `/api/projects/${projectId()}${suffix}`;

  // No default `auth`: ingestion carries the project key in the body, while
  // management calls pass the personal-key header per call.
  const { call } = createHttpClient({
    baseUrl: host,
    label: "PostHog API",
    fetchImpl: doFetch,
  });

  return {
    async capture(input) {
      await call("/capture/", {
        method: "POST",
        body: compact({
          api_key: projectApiKey(),
          event: input.event,
          distinct_id: input.distinctId,
          properties: input.properties,
          timestamp: input.timestamp,
          uuid: input.eventId,
        }),
      });
    },

    async captureBatch(input) {
      await call("/batch/", {
        method: "POST",
        body: {
          api_key: projectApiKey(),
          batch: input.events.map((event) =>
            compact({
              event: event.event,
              distinct_id: event.distinctId,
              properties: event.properties,
              timestamp: event.timestamp,
              uuid: event.eventId,
            }),
          ),
        },
      });
    },

    async identify(input) {
      await call("/capture/", {
        method: "POST",
        body: compact({
          api_key: projectApiKey(),
          event: "$identify",
          distinct_id: input.distinctId,
          properties: compact({
            $set: input.properties,
            $set_once: input.propertiesSetOnce,
          }),
          uuid: input.eventId,
        }),
      });
    },

    async groupIdentify(input) {
      await call("/capture/", {
        method: "POST",
        body: compact({
          api_key: projectApiKey(),
          event: "$groupidentify",
          distinct_id: input.groupKey,
          properties: {
            $group_type: input.groupType,
            $group_key: input.groupKey,
            $group_set: input.properties,
          },
          uuid: input.eventId,
        }),
      });
    },

    async evaluateFlags(input) {
      const raw = await call("/flags/?v=2", {
        method: "POST",
        body: compact({
          api_key: projectApiKey(),
          distinct_id: input.distinctId,
          groups: input.groups,
          person_properties: input.personProperties,
          group_properties: input.groupProperties,
        }),
      });
      const rawFlags =
        raw?.flags && typeof raw.flags === "object" ? raw.flags : {};
      const flags: FlagEvaluationDTO[] = Object.entries(rawFlags).map(
        ([key, value]: [string, any]) => {
          const reason = value?.reason;
          return {
            key,
            enabled: value?.enabled ?? false,
            variant:
              typeof value?.variant === "string"
                ? value.variant
                : typeof value?.variant === "boolean"
                  ? value.variant
                  : null,
            reason:
              typeof reason === "string"
                ? reason
                : (reason?.description ?? reason?.code ?? null),
          };
        },
      );
      return { flags };
    },

    async createFeatureFlag(input) {
      const raw = await call(projectPath("/feature_flags/"), {
        method: "POST",
        headers: mgmtHeaders(),
        body: flagWriteBody({
          key: input.key,
          name: input.name,
          active: input.active,
          filters: input.filters,
          rolloutPercentage: input.rolloutPercentage,
        }),
      });
      return toFeatureFlagDTO(raw);
    },

    async updateFeatureFlag(input) {
      const raw = await call(projectPath(`/feature_flags/${input.flagId}/`), {
        method: "PATCH",
        headers: mgmtHeaders(),
        body: flagWriteBody({
          name: input.name,
          active: input.active,
          filters: input.filters,
          rolloutPercentage: input.rolloutPercentage,
        }),
      });
      return toFeatureFlagDTO(raw);
    },

    async runQuery(input) {
      const raw = await call(projectPath("/query/"), {
        method: "POST",
        headers: mgmtHeaders(),
        body: compact({
          query: input.query,
          client_query_id: input.clientQueryId,
          refresh: "force_async",
          name: input.name,
        }),
      });
      const status = queryStatus(raw);
      return {
        queryId: status?.id ?? input.clientQueryId,
        complete: status?.complete === true,
        error: status?.error === true,
        errorMessage: status?.error_message ?? null,
      };
    },

    async getQuery(input) {
      const raw = await call(projectPath(`/query/${input.queryId}/`), {
        method: "GET",
        headers: mgmtHeaders(),
      });
      const status = queryStatus(raw);
      const complete = status?.complete === true;
      const error = status?.error === true;
      const errorMessage = status?.error_message ?? null;
      if (complete && !error) {
        const results = (status?.results ?? null) as JsonValue;
        const byteCount = Buffer.byteLength(JSON.stringify(results), "utf8");
        return {
          queryId: input.queryId,
          complete: true,
          error: false,
          errorMessage: null,
          results,
          byteCount,
        };
      }
      return { queryId: input.queryId, complete, error, errorMessage };
    },

    async createExport(input) {
      const raw = await call(projectPath("/exports/"), {
        method: "POST",
        headers: mgmtHeaders(),
        body: compact({
          export_format: input.exportFormat,
          insight: input.insightId,
          dashboard: input.dashboardId,
          export_context: input.query ? { source: input.query } : undefined,
        }),
      });
      return {
        exportId: String(raw?.id ?? ""),
        status: toExportStatus(raw),
      };
    },

    async getExport(exportId) {
      const raw = await call(projectPath(`/exports/${exportId}/`), {
        method: "GET",
        headers: mgmtHeaders(),
      });
      const status = toExportStatus(raw);
      if (status !== "completed") {
        return { exportId, status };
      }
      const downloadUrl = await captureDownloadUrl(exportId);
      return { exportId, status, downloadUrl };
    },

    async createAnnotation(input) {
      const raw = await call(projectPath("/annotations/"), {
        method: "POST",
        headers: mgmtHeaders(),
        body: compact({
          content: input.content,
          date_marker: input.dateMarker,
          scope: input.scope,
          dashboard_item: input.dashboardItemId,
        }),
      });
      return {
        id: typeof raw?.id === "number" ? raw.id : 0,
        content: raw?.content ?? input.content,
        dateMarker: raw?.date_marker ?? "",
        scope: raw?.scope ?? (input.scope ?? "project"),
      };
    },
  };

  /**
   * Resolve the export's presigned download URL by following *only* the content
   * endpoint's redirect. `redirect: "manual"` means the file bytes are never
   * loaded — we read the `Location` header and hand back the final HTTPS URL.
   */
  async function captureDownloadUrl(exportId: string): Promise<string> {
    const url = `${host()}${projectPath(`/exports/${exportId}/content/`)}`;
    const res = await redirectFetch(url, {
      method: "GET",
      headers: { ...mgmtHeaders() },
      redirect: "manual",
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (location) return location;
    }
    throw new Error(
      `PostHog export ${exportId} content did not redirect to a download URL (status ${res.status}).`,
    );
  }
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: PostHogDeps = { posthog: posthogFetchPort() };
