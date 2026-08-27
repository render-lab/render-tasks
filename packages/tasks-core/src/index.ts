// @render-lab/tasks-core — shared mechanism for Render task packages.
//
// This package defines NO tasks and never calls `task()`, so it carries no
// TaskRegistry risk (ADR-0001). It is a plain utility library: task packages
// depend on it as a regular dependency and layer their vendor-specific ports,
// DTO mapping, and retry policy on top. See ADR-0014.

export {
  createHttpClient,
  throwIfNotOk,
  type FetchLike,
  type CallInit,
  type HttpClient,
  type HttpClientOptions,
  type HttpRetryOptions,
} from "./http.js";
export { isRetryable } from "./retryable.js";
export { pollUntil, pollGate, awaitRetry, type GateState } from "./poll.js";
export {
  boundedText,
  boundedBinary,
  assertByteLimit,
  validateByteLimit,
  MAX_TEXT_BYTES,
  MAX_BINARY_BYTES,
  type BoundedText,
  type BoundedBinary,
  type BoundedCollection,
} from "./bounded.js";
export {
  googleAccessToken,
  type GoogleAccessTokenOptions,
} from "./googleAuth.js";
