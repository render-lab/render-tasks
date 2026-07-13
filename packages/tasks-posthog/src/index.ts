// @render-lab/tasks-posthog — durable PostHog tasks.
//
// Importing this module registers the posthog.* tasks (capture, captureBatch,
// identify, groupIdentify, evaluateFlags, createFeatureFlag, updateFeatureFlag,
// runQuery, awaitQuery, createExport, awaitExport, createAnnotation) with the
// Workflows TaskRegistry as a side effect. PostHog defines no single generic
// outbound webhook signature contract, so this pack ships no `./webhooks`
// subpath (ADR-0017 applies only where a vendor owns a signing scheme).

export * from "./types.js";
export {
  posthogFetchPort,
  defaultDeps,
  type PostHogPort,
  type PostHogDeps,
  type PostHogHttpPortOptions,
} from "./client.js";
export {
  POSTHOG_RETRY,
  POSTHOG_NO_RETRY,
  POSTHOG_QUERY_RETRY,
  POSTHOG_EXPORT_RETRY,
} from "./retry.js";
export { capture, captureImpl } from "./capture.js";
export {
  captureBatch,
  captureBatchImpl,
  MIN_BATCH_EVENTS,
  MAX_BATCH_EVENTS,
  MAX_BATCH_BODY_BYTES,
} from "./captureBatch.js";
export { identify, identifyImpl } from "./identify.js";
export { groupIdentify, groupIdentifyImpl } from "./groupIdentify.js";
export { evaluateFlags, evaluateFlagsImpl } from "./evaluateFlags.js";
export { createFeatureFlag, createFeatureFlagImpl } from "./createFeatureFlag.js";
export {
  updateFeatureFlag,
  updateFeatureFlagImpl,
  assertRollout,
  MIN_ROLLOUT,
  MAX_ROLLOUT,
} from "./updateFeatureFlag.js";
export { runQuery, runQueryImpl } from "./runQuery.js";
export {
  awaitQuery,
  awaitQueryImpl,
  DEFAULT_QUERY_RESULT_BYTES,
  MAX_QUERY_RESULT_BYTES,
} from "./awaitQuery.js";
export { createExport, createExportImpl } from "./createExport.js";
export { awaitExport, awaitExportImpl } from "./awaitExport.js";
export { createAnnotation, createAnnotationImpl } from "./createAnnotation.js";
