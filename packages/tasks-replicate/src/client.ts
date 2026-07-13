import Replicate from "replicate";
import type {
  FileObject,
  Model,
  Prediction,
  Training,
  WebhookEventType,
} from "replicate";
import { assertByteLimit } from "@render-lab/tasks-core";
import {
  DEFAULT_TRANSFER_MAX_BYTES,
  assertMediaSource,
  type MediaSource,
  type UrlMediaResult,
} from "@render-lab/media-contract";
import type {
  CreatePredictionInput,
  CreateTrainingInput,
  FileDTO,
  JsonValue,
  ModelDTO,
  PredictionDTO,
  ReplicateStatus,
  TrainingDTO,
  UploadFileInput,
} from "./types.js";

/**
 * The slice of Replicate the tasks need. Impls depend on this port so they can
 * be unit-tested with a fake; the default implementation wraps the `replicate`
 * SDK. Only JSON DTOs cross this boundary — no `replicate` type, `Blob`,
 * `Buffer`, or `ReadableStream` escapes it (ADR-0003).
 */
export interface ReplicatePort {
  createPrediction(input: CreatePredictionInput): Promise<PredictionDTO>;
  getPrediction(predictionId: string): Promise<PredictionDTO>;
  cancelPrediction(predictionId: string): Promise<PredictionDTO>;
  createTraining(input: CreateTrainingInput): Promise<TrainingDTO>;
  getTraining(trainingId: string): Promise<TrainingDTO>;
  cancelTraining(trainingId: string): Promise<TrainingDTO>;
  uploadFile(input: UploadFileInput): Promise<FileDTO>;
  getFile(fileId: string): Promise<FileDTO>;
  deleteFile(fileId: string): Promise<void>;
  getModel(owner: string, name: string): Promise<ModelDTO>;
}

export interface ReplicateDeps {
  replicate: ReplicatePort;
}

// --- Structural SDK seam --------------------------------------------------
//
// `ReplicateSdk` names only the exact `replicate` methods this port calls,
// with option shapes loose enough that the injected `fetch` fake drives them.
// Deliberately absent: `replicate.run()`, `replicate.wait()`, and `stream()` —
// durable retries own the waiting, so the port must never poll or block
// internally (the plan forbids any SDK waiter).

interface ReplicateSdk {
  predictions: {
    create(options: {
      input: object;
      version?: string;
      model?: string;
      webhook?: string;
      webhook_events_filter?: WebhookEventType[];
      [key: string]: unknown;
    }): Promise<Prediction>;
    get(predictionId: string): Promise<Prediction>;
    cancel(predictionId: string): Promise<Prediction>;
  };
  trainings: {
    create(
      modelOwner: string,
      modelName: string,
      versionId: string,
      options: {
        destination: string;
        input: object;
        webhook?: string;
        webhook_events_filter?: WebhookEventType[];
        [key: string]: unknown;
      },
    ): Promise<Training>;
    get(trainingId: string): Promise<Training>;
    cancel(trainingId: string): Promise<Training>;
  };
  files: {
    create(
      file: Blob,
      metadata?: Record<string, unknown>,
    ): Promise<FileObject>;
    get(fileId: string): Promise<FileObject>;
    delete(fileId: string): Promise<boolean>;
  };
  models: {
    get(modelOwner: string, modelName: string): Promise<Model>;
  };
}

export interface ReplicateSdkPortOptions {
  token?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}

// --- JSON + media mapping helpers ----------------------------------------

/** Recursively coerce an arbitrary SDK value into a JSON-serializable value. */
function toJson(value: unknown): JsonValue {
  if (value === null || value === undefined) return null;
  const t = typeof value;
  if (t === "string" || t === "boolean") return value as JsonValue;
  if (t === "number") return Number.isFinite(value as number) ? (value as number) : null;
  if (Array.isArray(value)) return value.map(toJson);
  if (t === "object") {
    const out: { [key: string]: JsonValue } = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = toJson(v);
    }
    return out;
  }
  return null;
}

/** True only for a real `MediaSource`, so plain JSON input passes through unchanged. */
function isMediaSource(value: unknown): value is MediaSource {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as {
    kind?: unknown;
    url?: unknown;
    dataUri?: unknown;
    contentType?: unknown;
    byteCount?: unknown;
  };
  if (v.kind === "url") return typeof v.url === "string";
  if (v.kind === "dataUri") {
    return (
      typeof v.dataUri === "string" &&
      typeof v.contentType === "string" &&
      typeof v.byteCount === "number"
    );
  }
  return false;
}

/**
 * Recursively convert a value destined for a model input, replacing any
 * `MediaSource` with its validated HTTPS URL or bounded data URI. Replicate
 * resolves both to the model; no binary crosses the task boundary.
 */
function convertValue(value: unknown): JsonValue {
  if (isMediaSource(value)) {
    assertMediaSource(value);
    return value.kind === "url" ? value.url : value.dataUri;
  }
  if (value === null || value === undefined) return null;
  const t = typeof value;
  if (t === "string" || t === "boolean") return value as JsonValue;
  if (t === "number") return Number.isFinite(value as number) ? (value as number) : null;
  if (Array.isArray(value)) return value.map(convertValue);
  if (t === "object") {
    const out: { [key: string]: JsonValue } = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = convertValue(v);
    }
    return out;
  }
  return null;
}

function convertInput(
  input: Record<string, JsonValue | MediaSource>,
): Record<string, JsonValue> {
  const out: Record<string, JsonValue> = {};
  for (const [k, v] of Object.entries(input)) out[k] = convertValue(v);
  return out;
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** Guess a content type from a URL's file extension; default to octet-stream. */
function guessContentType(url: string): string {
  const path = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return url.toLowerCase();
    }
  })();
  const ext = path.slice(path.lastIndexOf(".") + 1);
  const byExt: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    flac: "audio/flac",
    json: "application/json",
    txt: "text/plain",
  };
  return byExt[ext] ?? "application/octet-stream";
}

function collectUrls(value: JsonValue, out: string[]): void {
  if (typeof value === "string") {
    if (isHttpsUrl(value)) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) collectUrls(v, out);
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const v of Object.values(value)) collectUrls(v, out);
  }
}

/** Extract every HTTPS file URL nested anywhere in a prediction/training output. */
function extractMedia(output: unknown): UrlMediaResult[] {
  const urls: string[] = [];
  collectUrls(toJson(output), urls);
  return urls.map((url) => ({
    kind: "url" as const,
    url,
    metadata: {
      contentType: guessContentType(url),
      byteCount: null,
      truncated: false,
    },
  }));
}

/**
 * Normalize the SDK status to the pack's five-state union. Replicate's
 * `"aborted"` folds into `"canceled"` so callers see one canceled terminal.
 */
function toStatus(status: string): ReplicateStatus {
  switch (status) {
    case "starting":
    case "processing":
    case "succeeded":
    case "failed":
    case "canceled":
      return status;
    case "aborted":
      return "canceled";
    default:
      return "failed";
  }
}

function errorToString(err: unknown): string | null {
  if (err === null || err === undefined) return null;
  if (typeof err === "string") return err.length > 0 ? err : null;
  const json = toJson(err);
  return json === null ? null : JSON.stringify(json);
}

function toPredictionDTO(p: Prediction): PredictionDTO {
  return {
    predictionId: p.id,
    status: toStatus(p.status),
    output: p.output === undefined ? null : toJson(p.output),
    outputMedia: extractMedia(p.output),
    error: errorToString(p.error),
    logs: p.logs ?? null,
    webUrl: p.urls?.web ?? null,
  };
}

function toTrainingDTO(t: Training): TrainingDTO {
  return {
    trainingId: t.id,
    status: toStatus(t.status),
    output: t.output === undefined ? null : toJson(t.output),
    outputMedia: extractMedia(t.output),
    error: errorToString(t.error),
  };
}

function fileName(metadata: Record<string, unknown> | undefined): string | null {
  if (!metadata) return null;
  const filename = metadata.filename ?? metadata.name;
  return typeof filename === "string" ? filename : null;
}

function toFileDTO(f: FileObject): FileDTO {
  return {
    fileId: f.id,
    name: fileName(f.metadata),
    contentType: f.content_type ?? null,
    byteCount: typeof f.size === "number" ? f.size : null,
    url: f.urls.get,
    expiresAt: f.expires_at ?? null,
  };
}

function toModelDTO(m: Model): ModelDTO {
  return {
    owner: m.owner,
    name: m.name,
    description: m.description ?? null,
    visibility: m.visibility ?? null,
    latestVersionId: m.latest_version?.id ?? null,
  };
}

// --- Error classification -------------------------------------------------
//
// The `replicate` SDK throws `ApiError` carrying the HTTP `response`. A repeated
// cancel/delete against an already-terminal or missing resource surfaces as
// 404/409; that is normalized to success rather than propagated (ADR-0005).

function errorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object") {
    const e = err as {
      response?: { status?: unknown };
      status?: unknown;
      statusCode?: unknown;
    };
    if (e.response && typeof e.response === "object") {
      const s = (e.response as { status?: unknown }).status;
      if (typeof s === "number") return s;
    }
    if (typeof e.status === "number") return e.status;
    if (typeof e.statusCode === "number") return e.statusCode;
  }
  return undefined;
}

function isAlreadyTerminalOrMissing(err: unknown): boolean {
  const status = errorStatus(err);
  return status === 404 || status === 409;
}

// --- Bounded source fetch -------------------------------------------------

/**
 * Resolve a `MediaSource` to bounded bytes for a multipart upload. A URL source
 * is fetched under an explicit byte limit; a data URI is decoded after the
 * contract validates it (already ≤ 1 MiB). Never returns a partial payload.
 */
async function sourceToBlob(
  source: MediaSource,
  maxBytes: number,
  fetchImpl: typeof fetch,
): Promise<Blob> {
  assertMediaSource(source);
  if (source.kind === "dataUri") {
    const prefix = `data:${source.contentType};base64,`;
    const payload = source.dataUri.slice(prefix.length);
    const bytes = new Uint8Array(Buffer.from(payload, "base64"));
    assertByteLimit("Upload source", bytes, maxBytes);
    return new Blob([bytes], { type: source.contentType });
  }
  const res = await fetchImpl(source.url, { headers: source.headers });
  if (!res.ok) {
    throw new Error(
      `Fetching upload source failed with HTTP ${res.status}. Provide a reachable HTTPS URL or a bounded data URI.`,
    );
  }
  const declared = res.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) {
    throw new Error(
      `Upload source is ${declared} bytes, above the maxBytes limit of ${maxBytes}. ` +
        `Narrow the source or upload it out of band and pass its URL.`,
    );
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  assertByteLimit("Upload source", bytes, maxBytes);
  const contentType = res.headers.get("content-type") ?? "application/octet-stream";
  return new Blob([bytes], { type: contentType });
}

// --- Default SDK-backed port ---------------------------------------------

/**
 * Default Replicate port backed by the `replicate` SDK. `REPLICATE_API_TOKEN`
 * is read lazily on the first port call (never at import), so pulling in the
 * package for one task doesn't require the token up front (ADR-0007). The SDK
 * performs no request retries; the durable task retry is the only retry.
 */
export function replicateSdkPort(options: ReplicateSdkPortOptions = {}): ReplicatePort {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  let sdk: ReplicateSdk | undefined;
  const getSdk = (): ReplicateSdk => {
    if (!sdk) {
      const auth = options.token ?? env.REPLICATE_API_TOKEN;
      if (!auth) {
        throw new Error(
          "REPLICATE_API_TOKEN is not set. Replicate tasks read it lazily on first use; set it in the environment.",
        );
      }
      // `useFileOutput: false` keeps output as plain URL strings instead of
      // `FileOutput` streams, so only JSON crosses the task boundary. The
      // concrete client's generics don't line up structurally with the seam,
      // so we assert it here — the one place the SDK meets the port.
      sdk = new Replicate({
        auth,
        fetch: fetchImpl as unknown as Replicate["fetch"],
        useFileOutput: false,
      }) as unknown as ReplicateSdk;
    }
    return sdk;
  };

  return {
    async createPrediction(input) {
      const options: {
        input: object;
        version: string;
        webhook?: string;
        webhook_events_filter?: WebhookEventType[];
        [key: string]: unknown;
      } = {
        version: input.version,
        input: convertInput(input.input),
      };
      if (input.webhookUrl) options.webhook = input.webhookUrl;
      if (input.webhookEvents) options.webhook_events_filter = input.webhookEvents;
      if (input.cancelAfter) options.cancelAfter = input.cancelAfter;
      return toPredictionDTO(await getSdk().predictions.create(options));
    },

    async getPrediction(predictionId) {
      return toPredictionDTO(await getSdk().predictions.get(predictionId));
    },

    async cancelPrediction(predictionId) {
      const client = getSdk();
      try {
        return toPredictionDTO(await client.predictions.cancel(predictionId));
      } catch (err) {
        // Already-terminal / missing: read the current state so an idempotent
        // cancel retry converges instead of failing.
        if (isAlreadyTerminalOrMissing(err)) {
          return toPredictionDTO(await client.predictions.get(predictionId));
        }
        throw err;
      }
    },

    async createTraining(input) {
      const options: {
        destination: string;
        input: object;
        webhook?: string;
        [key: string]: unknown;
      } = {
        destination: input.destination,
        input: convertInput(input.input),
      };
      if (input.webhookUrl) options.webhook = input.webhookUrl;
      return toTrainingDTO(
        await getSdk().trainings.create(
          input.owner,
          input.model,
          input.versionId,
          options,
        ),
      );
    },

    async getTraining(trainingId) {
      return toTrainingDTO(await getSdk().trainings.get(trainingId));
    },

    async cancelTraining(trainingId) {
      const client = getSdk();
      try {
        return toTrainingDTO(await client.trainings.cancel(trainingId));
      } catch (err) {
        if (isAlreadyTerminalOrMissing(err)) {
          return toTrainingDTO(await client.trainings.get(trainingId));
        }
        throw err;
      }
    },

    async uploadFile(input) {
      const maxBytes = input.maxSourceBytes ?? DEFAULT_TRANSFER_MAX_BYTES;
      const blob = await sourceToBlob(input.source, maxBytes, fetchImpl);
      const metadata = input.name ? { filename: input.name } : undefined;
      return toFileDTO(await getSdk().files.create(blob, metadata));
    },

    async getFile(fileId) {
      return toFileDTO(await getSdk().files.get(fileId));
    },

    async deleteFile(fileId) {
      try {
        await getSdk().files.delete(fileId);
      } catch (err) {
        if (!isAlreadyTerminalOrMissing(err)) throw err;
      }
    },

    async getModel(owner, name) {
      return toModelDTO(await getSdk().models.get(owner, name));
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: ReplicateDeps = { replicate: replicateSdkPort() };
