// @render-lab/tasks-langsmith — durable LangSmith evaluation tasks.
//
// Importing this module registers the langsmith.* tasks (ensureDataset,
// upsertExamples, listExamples, ensureExperiment, logExperimentRuns,
// closeExperiment, getExperimentStats, gateExperiment, addFeedback,
// createComparison, startReview, awaitReview) with the Workflows TaskRegistry as
// a side effect. The `./webhooks` subpath — the signed LangSmith Engine event
// adapter — is registration-free and is NOT re-exported here (ADR-0017).

export * from "./types.js";
export {
  langSmithHybridPort,
  defaultDeps,
  toJson,
  type LangSmithPort,
  type LangSmithDeps,
  type LangSmithHybridPortOptions,
  type LangSmithSdk,
  type LangSmithSdkFactory,
  type FetchLike,
} from "./client.js";
export {
  LANGSMITH_RETRY,
  LANGSMITH_NO_RETRY,
  LANGSMITH_REVIEW_RETRY,
} from "./retry.js";
export { ensureDataset, ensureDatasetImpl } from "./ensureDataset.js";
export { upsertExamples, upsertExamplesImpl } from "./upsertExamples.js";
export { listExamples, listExamplesImpl } from "./listExamples.js";
export { ensureExperiment, ensureExperimentImpl } from "./ensureExperiment.js";
export {
  logExperimentRuns,
  logExperimentRunsImpl,
} from "./logExperimentRuns.js";
export { closeExperiment, closeExperimentImpl } from "./closeExperiment.js";
export {
  getExperimentStats,
  getExperimentStatsImpl,
} from "./getExperimentStats.js";
export { gateExperiment, gateExperimentImpl } from "./gateExperiment.js";
export { addFeedback, addFeedbackImpl } from "./addFeedback.js";
export { createComparison, createComparisonImpl } from "./createComparison.js";
export { startReview, startReviewImpl } from "./startReview.js";
export { awaitReview, awaitReviewImpl } from "./awaitReview.js";
