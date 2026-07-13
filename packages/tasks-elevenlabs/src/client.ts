import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import {
  assertInlineByteCount,
  assertMediaDestination,
  assertMediaSource,
  DEFAULT_TRANSFER_MAX_BYTES,
  MAX_INLINE_MEDIA_BYTES,
  type Base64MediaResult,
  type MediaDestination,
  type MediaResult,
  type MediaSource,
  type UploadedMediaResult,
} from "@render-lab/media-contract";
import type {
  CloneVoiceInput,
  CreateDubbingInput,
  CreateSoundEffectInput,
  CreateSpeechInput,
  DubbingDTO,
  DubbingStatus,
  ExportDubbingInput,
  IsolateAudioInput,
  ListVoicesInput,
  MediaDelivery,
  TransformVoiceInput,
  VoiceDTO,
} from "./types.js";

/**
 * The slice of ElevenLabs the tasks need. Impls depend on this port so they can
 * be unit-tested with a fake; the default implementation wraps
 * `@elevenlabs/elevenlabs-js`. Only JSON DTOs and the shared bounded-media
 * contract cross this boundary — no SDK type, Buffer, or stream escapes
 * (ADR-0003, ADR-0021). Deletes normalize an already-missing resource to
 * success, so `deleteVoice` / `deleteDubbing` resolve rather than throw.
 */
export interface ElevenLabsPort {
  listVoices(input: ListVoicesInput): Promise<VoiceDTO[]>;
  cloneVoice(input: CloneVoiceInput): Promise<VoiceDTO>;
  deleteVoice(voiceId: string): Promise<void>;
  createSpeech(input: CreateSpeechInput): Promise<MediaResult>;
  transformVoice(input: TransformVoiceInput): Promise<MediaResult>;
  createSoundEffect(input: CreateSoundEffectInput): Promise<MediaResult>;
  isolateAudio(input: IsolateAudioInput): Promise<MediaResult>;
  createDubbing(input: CreateDubbingInput): Promise<DubbingDTO>;
  getDubbing(dubbingId: string): Promise<DubbingDTO>;
  exportDubbing(input: ExportDubbingInput): Promise<MediaResult>;
  deleteDubbing(dubbingId: string): Promise<void>;
}

export interface ElevenLabsDeps {
  elevenlabs: ElevenLabsPort;
}

// --- Structural SDK seam --------------------------------------------------
//
// `ElevenLabsSdk` names only the exact `@elevenlabs/elevenlabs-js` methods this
// port calls, described by package-local shapes rather than the SDK's generic
// Fern types. This keeps any injected test fake trivial and stops an SDK type
// from leaking out of `client.ts`. Deliberately absent: every streaming and
// timestamp variant — durable retries own the waiting and the bounded-media
// contract owns delivery, so the port collects a single audio body per call.

/** Per-request override: vendor retries are always disabled (ADR-0005). */
interface SdkRequestOptions {
  maxRetries: number;
}

/** SDK multipart upload input; the port only ever hands it a `Blob`. */
type SdkUploadable = Blob;

interface SdkVoice {
  voiceId: string;
  name?: string;
  category?: string;
  description?: string;
}

interface SdkDubbing {
  dubbingId: string;
  name?: string;
  status: string;
  targetLanguages?: string[];
  error?: string;
}

export interface ElevenLabsSdk {
  textToSpeech: {
    convert(
      voiceId: string,
      request: { text: string; modelId?: string; outputFormat?: string },
      requestOptions?: SdkRequestOptions,
    ): Promise<ReadableStream<Uint8Array>>;
  };
  speechToSpeech: {
    convert(
      voiceId: string,
      request: { audio: SdkUploadable; modelId?: string; outputFormat?: string },
      requestOptions?: SdkRequestOptions,
    ): Promise<ReadableStream<Uint8Array>>;
  };
  textToSoundEffects: {
    convert(
      request: {
        text: string;
        durationSeconds?: number;
        promptInfluence?: number;
      },
      requestOptions?: SdkRequestOptions,
    ): Promise<ReadableStream<Uint8Array>>;
  };
  audioIsolation: {
    convert(
      request: { audio: SdkUploadable },
      requestOptions?: SdkRequestOptions,
    ): Promise<ReadableStream<Uint8Array>>;
  };
  voices: {
    getAll(
      request?: { search?: string },
      requestOptions?: SdkRequestOptions,
    ): Promise<{ voices: SdkVoice[] }>;
    delete(
      voiceId: string,
      requestOptions?: SdkRequestOptions,
    ): Promise<{ status?: string }>;
    ivc: {
      create(
        request: { name: string; files: SdkUploadable[]; description?: string },
        requestOptions?: SdkRequestOptions,
      ): Promise<{ voiceId: string; requiresVerification?: boolean }>;
    };
  };
  dubbing: {
    create(
      request: {
        sourceUrl?: string;
        file?: SdkUploadable;
        name?: string;
        sourceLang?: string;
        targetLang?: string;
      },
      requestOptions?: SdkRequestOptions,
    ): Promise<{ dubbingId: string; expectedDurationSec?: number }>;
    get(
      dubbingId: string,
      requestOptions?: SdkRequestOptions,
    ): Promise<SdkDubbing>;
    delete(
      dubbingId: string,
      requestOptions?: SdkRequestOptions,
    ): Promise<{ status?: string }>;
    audio: {
      get(
        dubbingId: string,
        languageCode: string,
        requestOptions?: SdkRequestOptions,
      ): Promise<ReadableStream<Uint8Array>>;
    };
  };
}

/** Factory seam so tests inject a structural fake instead of constructing the SDK. */
export interface ElevenLabsSdkFactory {
  create(options: { apiKey: string; fetchImpl?: typeof fetch }): ElevenLabsSdk;
}

export interface ElevenLabsSdkPortOptions {
  apiKey?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  sdkFactory?: ElevenLabsSdkFactory;
}

// --- Mapping helpers ------------------------------------------------------

/** ElevenLabs reports free-form dubbing states; fold them into our closed union. */
export function normalizeDubbingStatus(status: string): DubbingStatus {
  switch (status) {
    case "dubbed":
      return "dubbed";
    case "failed":
      return "failed";
    case "dubbing":
      return "dubbing";
    case "queued":
      return "queued";
    default:
      // Any not-yet-terminal state (e.g. "pending") reads as queued so an
      // awaiter keeps polling rather than treating it as done.
      return "queued";
  }
}

/** Map an SDK voice object into our JSON DTO. */
export function toVoiceDTO(voice: SdkVoice): VoiceDTO {
  return {
    voiceId: voice.voiceId,
    name: voice.name ?? "",
    category: voice.category ?? null,
    description: voice.description ?? null,
  };
}

/** Map an SDK dubbing metadata object into our JSON DTO. */
export function toDubbingDTO(dubbing: SdkDubbing): DubbingDTO {
  return {
    dubbingId: dubbing.dubbingId,
    name: dubbing.name ?? null,
    status: normalizeDubbingStatus(dubbing.status),
    targetLanguages: dubbing.targetLanguages ?? [],
    error: dubbing.error ?? null,
  };
}

// --- Error classification -------------------------------------------------
//
// `@elevenlabs/elevenlabs-js` throws `ElevenLabsError` with a numeric
// `statusCode`. A repeated delete against an already-removed resource surfaces
// as `404`, which the port normalizes to success so the read-retry converges.

function errorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object") {
    const e = err as { statusCode?: unknown; status?: unknown };
    if (typeof e.statusCode === "number") return e.statusCode;
    if (typeof e.status === "number") return e.status;
  }
  return undefined;
}

function isMissing(err: unknown): boolean {
  return errorStatus(err) === 404;
}

// --- Media transfer helpers ----------------------------------------------

/** Derive a best-effort audio content type from an ElevenLabs output format. */
function outputContentType(outputFormat?: string): string {
  if (!outputFormat) return "audio/mpeg";
  if (outputFormat.startsWith("mp3")) return "audio/mpeg";
  if (outputFormat.startsWith("pcm")) return "audio/pcm";
  if (outputFormat.startsWith("ulaw")) return "audio/basic";
  if (outputFormat.startsWith("alaw")) return "audio/basic";
  if (outputFormat.startsWith("opus")) return "audio/opus";
  return "audio/mpeg";
}

/**
 * Read a web `ReadableStream` into a single buffer, throwing (via `onOverflow`)
 * the moment the running total exceeds `maxBytes`. Never returns a partial
 * payload — media is all-or-nothing.
 */
async function collectStreamBounded(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
  onOverflow: (bytesSoFar: number) => Error,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) throw onOverflow(total);
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Fetch an HTTPS URL into a bounded buffer, aborting once `maxBytes` is exceeded. */
async function fetchBounded(
  url: string,
  headers: Record<string, string> | undefined,
  maxBytes: number,
  doFetch: typeof fetch,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; contentType: string }> {
  const res = await doFetch(url, { headers: headers ?? {} });
  if (!res.ok) {
    throw new Error(`Fetching media source failed with status ${res.status}.`);
  }
  const contentType =
    res.headers.get("content-type") ?? "application/octet-stream";
  if (!res.body) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > maxBytes) {
      throw new Error(
        `Media source is ${bytes.byteLength} bytes, above the maxSourceBytes limit of ${maxBytes}.`,
      );
    }
    return { bytes, contentType };
  }
  const bytes = await collectStreamBounded(
    res.body,
    maxBytes,
    (n) =>
      new Error(
        `Media source is at least ${n} bytes, above the maxSourceBytes limit of ${maxBytes}.`,
      ),
  );
  return { bytes, contentType };
}

/**
 * Resolve a task-input `MediaSource` to raw bytes for a multipart SDK upload.
 * A URL source is validated (HTTPS) then fetched under `maxBytes`; a data URI
 * is validated and decoded, then re-checked against `maxBytes`. Either path
 * rejects an oversized source before any SDK call.
 */
async function resolveSourceBytes(
  source: MediaSource,
  maxBytes: number,
  doFetch: typeof fetch,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; contentType: string }> {
  assertMediaSource(source);
  switch (source.kind) {
    case "url":
      return fetchBounded(source.url, source.headers, maxBytes, doFetch);
    case "dataUri": {
      const prefix = `data:${source.contentType};base64,`;
      const decoded = Buffer.from(source.dataUri.slice(prefix.length), "base64");
      const bytes = new Uint8Array(decoded.byteLength);
      bytes.set(decoded);
      if (bytes.byteLength > maxBytes) {
        throw new Error(
          `Media source is ${bytes.byteLength} bytes, above the maxSourceBytes limit of ${maxBytes}.`,
        );
      }
      return { bytes, contentType: source.contentType };
    }
    default: {
      const exhaustive: never = source;
      throw new Error(`Unhandled media source kind: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/** PUT bytes to a signed destination; never echo the signed URL in an error. */
async function uploadToDestination(
  bytes: Uint8Array<ArrayBuffer>,
  destination: MediaDestination,
  contentType: string,
  doFetch: typeof fetch,
): Promise<void> {
  const res = await doFetch(destination.url, {
    method: "PUT",
    headers: { "content-type": contentType, ...(destination.headers ?? {}) },
    body: bytes,
  });
  if (!res.ok) {
    throw new Error(
      `Uploading media to the signed destination failed with status ${res.status}.`,
    );
  }
}

/**
 * Deliver a generated-audio stream per the caller's `MediaDelivery`. With a
 * signed PUT destination, stream to it under its `maxBytes` and return an
 * uploaded reference. Without one, collect at most `maxInlineBytes` (capped at
 * the 1 MiB hard limit) and return base64, or reject oversized output with
 * guidance to supply a destination. Media is never truncated.
 */
async function deliverMedia(
  stream: ReadableStream<Uint8Array>,
  delivery: MediaDelivery,
  contentType: string,
  doFetch: typeof fetch,
): Promise<MediaResult> {
  const destination = delivery.destination;
  if (destination) {
    assertMediaDestination(destination);
    const bytes = await collectStreamBounded(
      stream,
      destination.maxBytes,
      (n) =>
        new Error(
          `Generated media is at least ${n} bytes, above the destination maxBytes of ${destination.maxBytes}.`,
        ),
    );
    await uploadToDestination(bytes, destination, contentType, doFetch);
    const result: UploadedMediaResult = {
      kind: "uploaded",
      reference: destination.reference,
      metadata: { contentType, byteCount: bytes.byteLength, truncated: false },
    };
    return result;
  }
  const cap = Math.min(
    delivery.maxInlineBytes ?? MAX_INLINE_MEDIA_BYTES,
    MAX_INLINE_MEDIA_BYTES,
  );
  const bytes = await collectStreamBounded(
    stream,
    cap,
    () =>
      new Error(
        `Generated media exceeds the ${cap}-byte inline limit. ` +
          `Provide a signed PUT destination for large media.`,
      ),
  );
  assertInlineByteCount(bytes.byteLength);
  const result: Base64MediaResult = {
    kind: "base64",
    base64: Buffer.from(bytes).toString("base64"),
    metadata: { contentType, byteCount: bytes.byteLength, truncated: false },
  };
  return result;
}

// --- Default SDK-backed port ---------------------------------------------

/** Default factory: constructs the real SDK client lazily with vendor retries off. */
const defaultSdkFactory: ElevenLabsSdkFactory = {
  create({ apiKey, fetchImpl }) {
    // The real client satisfies the methods `ElevenLabsSdk` names; its Fern
    // types don't line up structurally, so we assert the seam here — the one
    // place the concrete SDK meets the port.
    return new ElevenLabsClient({
      apiKey,
      maxRetries: 0,
      ...(fetchImpl ? { fetch: fetchImpl } : {}),
    }) as unknown as ElevenLabsSdk;
  },
};

/**
 * Default ElevenLabs port backed by `@elevenlabs/elevenlabs-js`.
 * `ELEVENLABS_API_KEY` is read lazily on the first port call (never at import),
 * so pulling in the package for one task doesn't require the key up front
 * (ADR-0007). Every SDK request passes `maxRetries: 0` (ADR-0005).
 */
export function elevenLabsSdkPort(
  options: ElevenLabsSdkPortOptions = {},
): ElevenLabsPort {
  const env = options.env ?? process.env;
  const factory = options.sdkFactory ?? defaultSdkFactory;
  const doFetch = options.fetchImpl ?? fetch;
  const noRetry: SdkRequestOptions = { maxRetries: 0 };

  let sdk: ElevenLabsSdk | undefined;
  const getSdk = (): ElevenLabsSdk => {
    if (!sdk) {
      const apiKey = options.apiKey ?? env.ELEVENLABS_API_KEY;
      if (!apiKey) {
        throw new Error(
          "ELEVENLABS_API_KEY is not set. ElevenLabs tasks read it lazily on first use; set it in the environment.",
        );
      }
      sdk = factory.create({ apiKey, fetchImpl: options.fetchImpl });
    }
    return sdk;
  };

  return {
    async listVoices(input) {
      const res = await getSdk().voices.getAll(
        input.search ? { search: input.search } : {},
        noRetry,
      );
      return res.voices.map(toVoiceDTO);
    },

    async cloneVoice(input) {
      const maxBytes = input.maxSourceBytes ?? DEFAULT_TRANSFER_MAX_BYTES;
      const files: Blob[] = [];
      for (const sample of input.samples) {
        const { bytes, contentType } = await resolveSourceBytes(
          sample,
          maxBytes,
          doFetch,
        );
        files.push(new Blob([bytes], { type: contentType }));
      }
      const res = await getSdk().voices.ivc.create(
        {
          name: input.name,
          files,
          ...(input.description ? { description: input.description } : {}),
        },
        noRetry,
      );
      return {
        voiceId: res.voiceId,
        name: input.name,
        category: null,
        description: input.description ?? null,
      };
    },

    async deleteVoice(voiceId) {
      try {
        await getSdk().voices.delete(voiceId, noRetry);
      } catch (err) {
        // A repeated delete against an already-removed voice is success, not an
        // error, so the read-retry converges instead of failing (ADR-0005).
        if (!isMissing(err)) throw err;
      }
    },

    async createSpeech(input) {
      const stream = await getSdk().textToSpeech.convert(
        input.voiceId,
        {
          text: input.text,
          ...(input.modelId ? { modelId: input.modelId } : {}),
          ...(input.outputFormat ? { outputFormat: input.outputFormat } : {}),
        },
        noRetry,
      );
      return deliverMedia(
        stream,
        input,
        outputContentType(input.outputFormat),
        doFetch,
      );
    },

    async transformVoice(input) {
      const maxBytes = input.maxSourceBytes ?? DEFAULT_TRANSFER_MAX_BYTES;
      const { bytes, contentType } = await resolveSourceBytes(
        input.source,
        maxBytes,
        doFetch,
      );
      const stream = await getSdk().speechToSpeech.convert(
        input.voiceId,
        {
          audio: new Blob([bytes], { type: contentType }),
          ...(input.modelId ? { modelId: input.modelId } : {}),
          ...(input.outputFormat ? { outputFormat: input.outputFormat } : {}),
        },
        noRetry,
      );
      return deliverMedia(
        stream,
        input,
        outputContentType(input.outputFormat),
        doFetch,
      );
    },

    async createSoundEffect(input) {
      const stream = await getSdk().textToSoundEffects.convert(
        {
          text: input.text,
          ...(input.durationSeconds !== undefined
            ? { durationSeconds: input.durationSeconds }
            : {}),
          ...(input.promptInfluence !== undefined
            ? { promptInfluence: input.promptInfluence }
            : {}),
        },
        noRetry,
      );
      return deliverMedia(stream, input, "audio/mpeg", doFetch);
    },

    async isolateAudio(input) {
      const maxBytes = input.maxSourceBytes ?? DEFAULT_TRANSFER_MAX_BYTES;
      const { bytes, contentType } = await resolveSourceBytes(
        input.source,
        maxBytes,
        doFetch,
      );
      const stream = await getSdk().audioIsolation.convert(
        { audio: new Blob([bytes], { type: contentType }) },
        noRetry,
      );
      return deliverMedia(stream, input, "audio/mpeg", doFetch);
    },

    async createDubbing(input) {
      const maxBytes = input.maxSourceBytes ?? DEFAULT_TRANSFER_MAX_BYTES;
      // A URL source is passed through as `sourceUrl` (no fetch); a data URI is
      // decoded and uploaded as a multipart file.
      const request: {
        sourceUrl?: string;
        file?: Blob;
        name?: string;
        sourceLang?: string;
        targetLang: string;
      } = {
        targetLang: input.targetLanguage,
        ...(input.name ? { name: input.name } : {}),
        ...(input.sourceLanguage ? { sourceLang: input.sourceLanguage } : {}),
      };
      if (input.source.kind === "url") {
        assertMediaSource(input.source);
        request.sourceUrl = input.source.url;
      } else {
        const { bytes, contentType } = await resolveSourceBytes(
          input.source,
          maxBytes,
          doFetch,
        );
        request.file = new Blob([bytes], { type: contentType });
      }
      // One vendor call only: the create response carries just the new ID, so
      // synthesize the freshly-queued DTO from it rather than a second GET that
      // could race the job's registration.
      const res = await getSdk().dubbing.create(request, noRetry);
      return {
        dubbingId: res.dubbingId,
        name: input.name ?? null,
        status: "queued",
        targetLanguages: [input.targetLanguage],
        error: null,
      };
    },

    async getDubbing(dubbingId) {
      const dubbing = await getSdk().dubbing.get(dubbingId, noRetry);
      return toDubbingDTO(dubbing);
    },

    async exportDubbing(input) {
      const stream = await getSdk().dubbing.audio.get(
        input.dubbingId,
        input.targetLanguage,
        noRetry,
      );
      return deliverMedia(stream, input, "audio/mpeg", doFetch);
    },

    async deleteDubbing(dubbingId) {
      try {
        await getSdk().dubbing.delete(dubbingId, noRetry);
      } catch (err) {
        if (!isMissing(err)) throw err;
      }
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: ElevenLabsDeps = { elevenlabs: elevenLabsSdkPort() };
