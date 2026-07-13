// @render-lab/media-contract — bounded media handoff contract (ADR-0022).
//
// This package is REGISTRATION-FREE: it defines no tasks, never calls `task()`,
// carries no vendor SDK or credentials, and makes no network calls. It owns the
// vendor-neutral media vocabulary — sources, destinations, results, and their
// validation — so media-producing and media-consuming task packs share one
// JSON-safe handoff. Generic byte-limit mechanism stays in `@render-lab/tasks-core`;
// this package layers media-specific policy (the 1 MiB inline cap and the
// URL / signed-PUT default) on top of it.

import { assertByteLimit, validateByteLimit } from "@render-lab/tasks-core";

// Decoded inline media (data URIs and base64 results) may never exceed this many
// bytes. Anything larger must use a URL source or a signed PUT destination.
export const MAX_INLINE_MEDIA_BYTES = 1_048_576;

// Default hard cap for a bounded transfer (fetch / stream) when a caller does not
// supply its own `maxSourceBytes`. Well below the 4 MB workflow argument limit for
// inline paths; larger for URL-to-URL transfers that never enter a task boundary.
export const DEFAULT_TRANSFER_MAX_BYTES = 104_857_600;

export interface UrlMediaSource {
  kind: "url";
  url: string;
  headers?: Record<string, string>;
}

export interface DataUriMediaSource {
  kind: "dataUri";
  dataUri: string;
  contentType: string;
  byteCount: number;
}

export type MediaSource = UrlMediaSource | DataUriMediaSource;

export interface MediaDestination {
  kind: "signedPut";
  reference: string;
  url: string;
  headers?: Record<string, string>;
  maxBytes: number;
  expiresAt?: string;
}

export interface MediaMetadata {
  contentType: string;
  byteCount: number | null;
  truncated: boolean;
}

export interface UrlMediaResult {
  kind: "url";
  url: string;
  expiresAt?: string;
  metadata: MediaMetadata;
}

export interface Base64MediaResult {
  kind: "base64";
  base64: string;
  metadata: MediaMetadata;
}

export interface UploadedMediaResult {
  kind: "uploaded";
  reference: string;
  metadata: MediaMetadata;
}

export type MediaResult =
  | UrlMediaResult
  | Base64MediaResult
  | UploadedMediaResult;

// Reject inline media whose decoded byte count exceeds the 1 MiB hard limit, and
// reject non-integer / negative counts. The guidance points callers at the two
// unbounded handoffs: a URL result or a signed PUT destination.
export function assertInlineByteCount(byteCount: number): void {
  if (byteCount > MAX_INLINE_MEDIA_BYTES) {
    throw new Error(
      `Inline media is ${byteCount} bytes, above the ${MAX_INLINE_MEDIA_BYTES}-byte inline limit. ` +
        `Return a URL result or provide a signed PUT destination for large media.`,
    );
  }
  // Reuse the generic mechanism to reject non-integers, zero, and negatives.
  validateByteLimit(byteCount, MAX_INLINE_MEDIA_BYTES);
}

// Validate a task-input media source. URL sources must be HTTPS. Data-URI sources
// must carry a matching base64 prefix, decode to their declared byte count, and
// stay within the inline limit.
export function assertMediaSource(source: MediaSource): void {
  switch (source.kind) {
    case "url": {
      let parsed: URL;
      try {
        parsed = new URL(source.url);
      } catch {
        throw new Error(`Media source url is not a valid URL: ${source.url}`);
      }
      if (parsed.protocol !== "https:") {
        throw new Error(
          `Media source url must use HTTPS, received ${parsed.protocol}. ` +
            `Use an HTTPS URL or a bounded data URI.`,
        );
      }
      return;
    }
    case "dataUri": {
      const prefix = `data:${source.contentType};base64,`;
      if (!source.dataUri.startsWith(prefix)) {
        throw new Error(
          `Data URI media must start with "data:${source.contentType};base64,".`,
        );
      }
      const payload = source.dataUri.slice(prefix.length);
      const decoded = Buffer.from(payload, "base64");
      // Hard cap on the actual decoded bytes via the generic mechanism, so a
      // dishonest byteCount cannot smuggle an oversized payload past the limit.
      assertByteLimit("Inline media", decoded, MAX_INLINE_MEDIA_BYTES);
      if (decoded.byteLength !== source.byteCount) {
        throw new Error(
          `Data URI media byteCount ${source.byteCount} does not match the decoded length ${decoded.byteLength}.`,
        );
      }
      assertInlineByteCount(source.byteCount);
      return;
    }
    default: {
      const exhaustive: never = source;
      throw new Error(
        `Unhandled media source kind: ${JSON.stringify(exhaustive)}`,
      );
    }
  }
}

// Validate a signed PUT destination. `reference` is a caller-chosen, nonsecret
// identifier and must be nonempty. `maxBytes` must be a positive integer. Error
// messages never include the signed `url`, which is a bearer secret.
export function assertMediaDestination(destination: MediaDestination): void {
  switch (destination.kind) {
    case "signedPut": {
      if (destination.reference.trim().length === 0) {
        throw new Error(
          "Media destination reference must be a nonempty, nonsecret identifier.",
        );
      }
      if (
        !Number.isInteger(destination.maxBytes) ||
        destination.maxBytes <= 0
      ) {
        throw new Error(
          `Media destination maxBytes must be a positive integer, received ${destination.maxBytes}.`,
        );
      }
      let parsed: URL;
      try {
        parsed = new URL(destination.url);
      } catch {
        throw new Error("Media destination url is not a valid URL.");
      }
      if (parsed.protocol !== "https:") {
        throw new Error("Media destination url must use HTTPS.");
      }
      return;
    }
    default: {
      const exhaustive: never = destination.kind;
      throw new Error(`Unhandled media destination kind: ${exhaustive}`);
    }
  }
}
