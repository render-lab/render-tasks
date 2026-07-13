import { v2 as cloudinaryV2 } from "cloudinary";
import {
  assertMediaSource,
  DEFAULT_TRANSFER_MAX_BYTES,
  type MediaSource,
  type UrlMediaSource,
} from "@render-lab/media-contract";
import type {
  CloudinaryAssetDTO,
  CloudinaryAssetRef,
  CloudinaryDeliveryType,
  CloudinaryResourceType,
  GenerateDerivativesInput,
  GenerateDerivativesResult,
  ReplaceAssetInput,
  SearchAssetsInput,
  SearchAssetsResult,
  UpdateAssetInput,
  UploadAssetInput,
  UploadLargeAssetInput,
  RenameAssetInput,
  DeleteAssetInput,
} from "./types.js";

/**
 * The slice of the Cloudinary v2 SDK the port needs, expressed structurally so
 * no `cloudinary` type ever leaks past the port boundary (ADR-0003) and so a
 * fake can be injected for hermetic tests. The default is `cloudinary.v2`,
 * cast through this seam. Method and option names are Cloudinary's own
 * snake_case; DTO mapping to camelCase happens below before anything crosses a
 * task boundary.
 */
export interface CloudinaryUploadStream {
  write(chunk: Uint8Array): unknown;
  end(chunk?: Uint8Array): unknown;
  destroy(error?: Error): unknown;
}

export interface CloudinarySearchBuilder {
  max_results(value: number): CloudinarySearchBuilder;
  next_cursor(value: string): CloudinarySearchBuilder;
  execute(): Promise<Record<string, unknown>>;
}

type UploadCallback = (
  error: unknown,
  result: Record<string, unknown> | undefined,
) => void;

export interface CloudinarySdk {
  config(options: Record<string, unknown>): unknown;
  uploader: {
    upload(
      file: string,
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
    upload_stream(
      options: Record<string, unknown>,
      callback: UploadCallback,
    ): CloudinaryUploadStream;
    upload_chunked_stream(
      options: Record<string, unknown>,
      callback: UploadCallback,
    ): CloudinaryUploadStream;
    explicit(
      publicId: string,
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
    rename(
      from: string,
      to: string,
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
    destroy(
      publicId: string,
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
    add_tag(
      tag: string,
      publicIds: string[],
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
    remove_tag(
      tag: string,
      publicIds: string[],
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
  };
  api: {
    resource(
      publicId: string,
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
    update(
      publicId: string,
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
    restore(
      publicIds: string[],
      options?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
  };
  search: {
    expression(value: string): CloudinarySearchBuilder;
  };
}

/**
 * Minimal streaming-fetch seam for URL media sources. Distinct from
 * `@render-lab/tasks-core`'s JSON-only `FetchLike` because uploads must read
 * the response as a byte stream and abort past a size cap — never buffer an
 * unbounded body or hand the URL to Cloudinary to fetch server-side.
 */
export interface MediaBodyReader {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(): Promise<void>;
}

export interface MediaBody {
  getReader(): MediaBodyReader;
}

export type MediaFetch = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; body: MediaBody | null }>;

/**
 * The slice of Cloudinary the tasks need, in JSON-serializable terms. Impls
 * depend on this port so they can be unit-tested with a fake; the default
 * implementation wraps the Cloudinary v2 SDK. Every method returns a plain DTO
 * — never a raw `UploadApiResponse` or `ResourceApiResponse`.
 */
export interface CloudinaryPort {
  ensureUpload(input: UploadAssetInput): Promise<CloudinaryAssetDTO>;
  ensureLargeUpload(input: UploadLargeAssetInput): Promise<CloudinaryAssetDTO>;
  replaceAsset(input: ReplaceAssetInput): Promise<CloudinaryAssetDTO>;
  getAsset(input: CloudinaryAssetRef): Promise<CloudinaryAssetDTO>;
  searchAssets(input: SearchAssetsInput): Promise<SearchAssetsResult>;
  updateAsset(input: UpdateAssetInput): Promise<CloudinaryAssetDTO>;
  renameAsset(input: RenameAssetInput): Promise<CloudinaryAssetDTO>;
  deleteAsset(input: DeleteAssetInput): Promise<void>;
  restoreAssets(assetIds: string[]): Promise<CloudinaryAssetDTO[]>;
  generateDerivatives(
    input: GenerateDerivativesInput,
  ): Promise<GenerateDerivativesResult>;
  addTags(publicIds: string[], tags: string[]): Promise<void>;
  removeTags(publicIds: string[], tags: string[]): Promise<void>;
}

export interface CloudinaryDeps {
  cloudinary: CloudinaryPort;
}

export interface CloudinarySdkPortOptions {
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
  env?: NodeJS.ProcessEnv;
  /** Seam for hermetic tests; defaults to the real `cloudinary.v2` SDK. */
  sdk?: CloudinarySdk;
  /** Seam for hermetic tests; defaults to the global `fetch`. */
  fetchImpl?: MediaFetch;
}

const DEFAULT_RESOURCE_TYPE: CloudinaryResourceType = "image";
const DEFAULT_DELIVERY_TYPE: CloudinaryDeliveryType = "upload";

function toResourceType(value: unknown): CloudinaryResourceType {
  return value === "video" || value === "raw" ? value : DEFAULT_RESOURCE_TYPE;
}

function toDeliveryType(value: unknown): CloudinaryDeliveryType {
  return value === "private" || value === "authenticated"
    ? value
    : DEFAULT_DELIVERY_TYPE;
}

function str(raw: Record<string, unknown>, key: string): string | null {
  const value = raw[key];
  return typeof value === "string" ? value : null;
}

function num(raw: Record<string, unknown>, key: string): number | null {
  const value = raw[key];
  return typeof value === "number" ? value : null;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** Best-effort MIME from resource type + format; `null` when unknowable. */
function deriveContentType(
  resourceType: CloudinaryResourceType,
  format: string | null,
): string | null {
  if (!format) return null;
  if (resourceType === "image") return `image/${format}`;
  if (resourceType === "video") return `video/${format}`;
  return null;
}

/**
 * Flatten Cloudinary's `context`, which may be `{ custom: { k: v } }` or a flat
 * `{ k: v }`, into a JSON-safe `Record<string, string>`. Nested/non-scalar
 * values are dropped rather than serialized to `"[object Object]"`.
 */
function normalizeContext(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const record = value as Record<string, unknown>;
  const custom = record["custom"];
  const source =
    custom && typeof custom === "object"
      ? (custom as Record<string, unknown>)
      : record;
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(source)) {
    if (entry == null || typeof entry === "object") continue;
    out[key] = String(entry);
  }
  return out;
}

/** Map any raw Cloudinary asset payload to the JSON-serializable DTO. */
export function toAssetDTO(rawValue: unknown): CloudinaryAssetDTO {
  const raw = (rawValue ?? {}) as Record<string, unknown>;
  const resourceType = toResourceType(raw["resource_type"]);
  const format = str(raw, "format");
  return {
    assetId: str(raw, "asset_id") ?? "",
    publicId: str(raw, "public_id") ?? "",
    version: num(raw, "version") ?? 0,
    resourceType,
    deliveryType: toDeliveryType(raw["type"]),
    format,
    contentType: deriveContentType(resourceType, format),
    byteCount: num(raw, "bytes") ?? 0,
    width: num(raw, "width"),
    height: num(raw, "height"),
    secureUrl: str(raw, "secure_url") ?? "",
    tags: toStringArray(raw["tags"]),
    context: normalizeContext(raw["context"]),
    createdAt: str(raw, "created_at") ?? "",
  };
}

/** Read Cloudinary's HTTP status off a thrown error (top-level or nested). */
function cloudinaryHttpCode(error: unknown): number | undefined {
  const record = error as
    | { http_code?: unknown; error?: { http_code?: unknown } }
    | null
    | undefined;
  if (record?.error && typeof record.error.http_code === "number") {
    return record.error.http_code;
  }
  return typeof record?.http_code === "number" ? record.http_code : undefined;
}

/** Convert a Cloudinary error into a plain `Error` (never surface the SDK object). */
function toError(error: unknown): Error {
  if (error instanceof Error) return error;
  const record = error as
    | { message?: unknown; error?: { message?: unknown } }
    | null
    | undefined;
  if (record?.error && typeof record.error.message === "string") {
    return new Error(record.error.message);
  }
  if (typeof record?.message === "string") return new Error(record.message);
  return new Error("Cloudinary request failed.");
}

/**
 * Default Cloudinary port backed by the `cloudinary` v2 SDK.
 *
 * Credentials are read and `cloudinary.config` is called lazily on first use
 * (ADR-0007), so constructing the port never touches the environment — only
 * the first task call does. Cloudinary exposes no request-retry setting, so the
 * durable task retry in `retry.ts` is the single source of truth (ADR-0005).
 * URL sources are pulled through a byte-counting stream that aborts above
 * `maxSourceBytes ?? DEFAULT_TRANSFER_MAX_BYTES`; a local file path is never
 * used and Cloudinary is never asked to fetch a remote URL itself.
 */
export function cloudinarySdkPort(
  options: CloudinarySdkPortOptions = {},
): CloudinaryPort {
  const sdk = options.sdk ?? (cloudinaryV2 as unknown as CloudinarySdk);
  const doFetch = options.fetchImpl ?? (fetch as unknown as MediaFetch);
  const env = options.env ?? process.env;
  let configured = false;

  function ensureConfigured(): void {
    if (configured) return;
    const cloudName = options.cloudName ?? env.CLOUDINARY_CLOUD_NAME;
    const apiKey = options.apiKey ?? env.CLOUDINARY_API_KEY;
    const apiSecret = options.apiSecret ?? env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      throw new Error(
        "CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET " +
          "are required for the cloudinary.* tasks.",
      );
    }
    sdk.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
    configured = true;
  }

  function baseOptions(ref: CloudinaryAssetRef): Record<string, unknown> {
    return {
      resource_type: ref.resourceType ?? DEFAULT_RESOURCE_TYPE,
      type: ref.deliveryType ?? DEFAULT_DELIVERY_TYPE,
    };
  }

  async function loadAsset(ref: CloudinaryAssetRef): Promise<CloudinaryAssetDTO> {
    ensureConfigured();
    const raw = await sdk.api.resource(ref.publicId, baseOptions(ref));
    return toAssetDTO(raw);
  }

  async function findAsset(
    ref: CloudinaryAssetRef,
  ): Promise<CloudinaryAssetDTO | null> {
    try {
      return await loadAsset(ref);
    } catch (error) {
      if (cloudinaryHttpCode(error) === 404) return null;
      throw toError(error);
    }
  }

  /** Stream a URL source into an upload stream, aborting past `maxBytes`. */
  function uploadFromUrl(
    source: UrlMediaSource,
    maxBytes: number,
    uploadOptions: Record<string, unknown>,
    large: boolean,
    chunkSizeBytes?: number,
  ): Promise<Record<string, unknown>> {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      let settled = false;
      const finish = (error: unknown, result?: Record<string, unknown>): void => {
        if (settled) return;
        settled = true;
        if (error) reject(toError(error));
        else resolve(result ?? {});
      };

      const streamOptions = large
        ? {
            ...uploadOptions,
            ...(chunkSizeBytes ? { chunk_size: chunkSizeBytes } : {}),
          }
        : uploadOptions;
      const uploadStream = large
        ? sdk.uploader.upload_chunked_stream(streamOptions, finish)
        : sdk.uploader.upload_stream(streamOptions, finish);

      void (async () => {
        let reader: MediaBodyReader | undefined;
        try {
          const response = await doFetch(source.url, {
            headers: source.headers ?? {},
          });
          if (!response.ok) {
            uploadStream.destroy();
            finish(
              new Error(
                `Cloudinary source fetch failed with status ${response.status}.`,
              ),
            );
            return;
          }
          if (!response.body) {
            uploadStream.destroy();
            finish(new Error("Cloudinary source response has no body stream."));
            return;
          }
          reader = response.body.getReader();
          let total = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > maxBytes) {
              uploadStream.destroy();
              await reader.cancel();
              finish(
                new Error(
                  `Cloudinary source exceeds ${maxBytes} bytes; raise maxSourceBytes or upload a smaller asset.`,
                ),
              );
              return;
            }
            uploadStream.write(value);
          }
          uploadStream.end();
        } catch (error) {
          uploadStream.destroy();
          await reader?.cancel().catch(() => {});
          finish(error);
        }
      })();
    });
  }

  async function upload(
    input: UploadAssetInput,
    uploadOptions: Record<string, unknown>,
    large: boolean,
    chunkSizeBytes?: number,
  ): Promise<CloudinaryAssetDTO> {
    ensureConfigured();
    assertMediaSource(input.source);
    const maxBytes = input.maxSourceBytes ?? DEFAULT_TRANSFER_MAX_BYTES;
    const source: MediaSource = input.source;
    switch (source.kind) {
      case "url": {
        const raw = await uploadFromUrl(
          source,
          maxBytes,
          uploadOptions,
          large,
          chunkSizeBytes,
        );
        return toAssetDTO(raw);
      }
      case "dataUri": {
        // assertMediaSource has already bounded this to <= 1 MiB, so a single
        // upload is safe even on the large path.
        const raw = await sdk.uploader.upload(source.dataUri, uploadOptions);
        return toAssetDTO(raw);
      }
      default: {
        const exhaustive: never = source;
        throw new Error(
          `Unhandled media source kind: ${JSON.stringify(exhaustive)}`,
        );
      }
    }
  }

  /** Upload options shared by ensure/replace, minus the overwrite policy. */
  function writeOptions(input: UploadAssetInput): Record<string, unknown> {
    return {
      public_id: input.publicId,
      ...baseOptions(input),
      ...(input.folder ? { folder: input.folder } : {}),
      ...(input.tags ? { tags: input.tags } : {}),
      ...(input.context ? { context: input.context } : {}),
    };
  }

  async function ensureUpload(
    input: UploadLargeAssetInput,
    large: boolean,
  ): Promise<CloudinaryAssetDTO> {
    const existing = await findAsset(input);
    if (existing) return existing;
    try {
      return await upload(
        input,
        { ...writeOptions(input), overwrite: false },
        large,
        large ? input.chunkSizeBytes : undefined,
      );
    } catch (error) {
      // Lost an upload race for the deterministic public id: fetch the winner.
      const winner = await findAsset(input);
      if (winner) return winner;
      throw toError(error);
    }
  }

  return {
    ensureUpload(input) {
      return ensureUpload(input, false);
    },

    ensureLargeUpload(input) {
      return ensureUpload(input, true);
    },

    async replaceAsset(input) {
      // Intentionally destructive overwrite; no find-or-create guard.
      return upload(
        input,
        {
          ...writeOptions(input),
          overwrite: true,
          ...(input.invalidate != null ? { invalidate: input.invalidate } : {}),
        },
        false,
      );
    },

    getAsset(input) {
      return loadAsset(input);
    },

    async searchAssets(input) {
      ensureConfigured();
      let builder = sdk.search.expression(input.expression);
      if (input.maxResults != null) builder = builder.max_results(input.maxResults);
      if (input.nextCursor != null) builder = builder.next_cursor(input.nextCursor);
      const raw = await builder.execute();
      const resources = Array.isArray(raw["resources"]) ? raw["resources"] : [];
      const totalCount = raw["total_count"];
      const nextCursor = raw["next_cursor"];
      return {
        assets: resources.map(toAssetDTO),
        nextCursor: typeof nextCursor === "string" ? nextCursor : null,
        totalCount:
          typeof totalCount === "number" ? totalCount : resources.length,
      };
    },

    async updateAsset(input) {
      ensureConfigured();
      const raw = await sdk.api.update(input.publicId, {
        ...baseOptions(input),
        ...(input.tags ? { tags: input.tags } : {}),
        ...(input.context ? { context: input.context } : {}),
        ...(input.moderationStatus
          ? { moderation_status: input.moderationStatus }
          : {}),
      });
      return toAssetDTO(raw);
    },

    async renameAsset(input) {
      ensureConfigured();
      try {
        const raw = await sdk.uploader.rename(input.publicId, input.toPublicId, {
          ...baseOptions(input),
          overwrite: false,
          ...(input.invalidate != null ? { invalidate: input.invalidate } : {}),
        });
        return toAssetDTO(raw);
      } catch (error) {
        // Source missing but destination present = already renamed; return it.
        if (cloudinaryHttpCode(error) === 404) {
          return loadAsset({
            publicId: input.toPublicId,
            resourceType: input.resourceType,
            deliveryType: input.deliveryType,
          });
        }
        throw toError(error);
      }
    },

    async deleteAsset(input) {
      ensureConfigured();
      try {
        // destroy returns { result: "ok" | "not found" }; "not found" is an
        // already-deleted success, not an error.
        await sdk.uploader.destroy(input.publicId, {
          ...baseOptions(input),
          ...(input.invalidate != null ? { invalidate: input.invalidate } : {}),
        });
      } catch (error) {
        if (cloudinaryHttpCode(error) === 404) return;
        throw toError(error);
      }
    },

    async restoreAssets(assetIds) {
      ensureConfigured();
      // Cloudinary keys the restore response by public id; map its asset values.
      const raw = await sdk.api.restore(assetIds);
      const values =
        raw && typeof raw === "object" ? Object.values(raw) : [];
      return values
        .filter(
          (value): value is Record<string, unknown> =>
            !!value &&
            typeof value === "object" &&
            typeof (value as Record<string, unknown>)["public_id"] === "string",
        )
        .map(toAssetDTO);
    },

    async generateDerivatives(input) {
      ensureConfigured();
      // Asynchronous eager generation: Cloudinary reports completion through the
      // notification webhook, so there is no poll/await task for this.
      const raw = await sdk.uploader.explicit(input.publicId, {
        ...baseOptions(input),
        eager: input.transformations,
        eager_async: true,
        eager_notification_url: input.notificationUrl,
      });
      const eager = Array.isArray(raw["eager"]) ? raw["eager"] : [];
      const transformations = input.transformations.map((transformation, i) => {
        const entry = eager[i];
        const secureUrl =
          entry &&
          typeof entry === "object" &&
          typeof (entry as Record<string, unknown>)["secure_url"] === "string"
            ? ((entry as Record<string, unknown>)["secure_url"] as string)
            : null;
        return { transformation, secureUrl };
      });
      return { publicId: input.publicId, accepted: true, transformations };
    },

    async addTags(publicIds, tags) {
      ensureConfigured();
      // Set-like and convergent: add_tag takes one tag at a time.
      for (const tag of tags) {
        await sdk.uploader.add_tag(tag, publicIds);
      }
    },

    async removeTags(publicIds, tags) {
      ensureConfigured();
      for (const tag of tags) {
        await sdk.uploader.remove_tag(tag, publicIds);
      }
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: CloudinaryDeps = { cloudinary: cloudinarySdkPort() };
