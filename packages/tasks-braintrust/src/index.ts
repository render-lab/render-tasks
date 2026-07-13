// @render-lab/tasks-braintrust — durable Braintrust evaluation tasks.
//
// Importing this module registers the braintrust.* tasks (ensureDataset,
// upsertDatasetRows, listDatasetRows, deleteDatasetRows, runEval,
// ensureExperiment, logExperimentResults, summarizeExperiment, gateExperiment,
// addFeedback, getReviewProgress, awaitReview) with the Workflows TaskRegistry
// as a side effect. Braintrust ships no signed webhook contract for this
// surface, so there is no `./webhooks` subpath (ADR-0017): review completion is
// polled via braintrust.awaitReview.

export * from "./types.js";
export {
  braintrustFetchPort,
  defaultDeps,
  buildReviewQuery,
  sqlIdentifier,
  sqlString,
  type BraintrustPort,
  type BraintrustDeps,
  type BraintrustFetchPortOptions,
  type FetchLike,
} from "./client.js";
export {
  BRAINTRUST_RETRY,
  BRAINTRUST_NO_RETRY,
  BRAINTRUST_REVIEW_RETRY,
} from "./retry.js";
export { ensureDataset, ensureDatasetImpl } from "./ensureDataset.js";
export {
  upsertDatasetRows,
  upsertDatasetRowsImpl,
} from "./upsertDatasetRows.js";
export { listDatasetRows, listDatasetRowsImpl } from "./listDatasetRows.js";
export {
  deleteDatasetRows,
  deleteDatasetRowsImpl,
} from "./deleteDatasetRows.js";
export { runEval, runEvalImpl } from "./runEval.js";
export { ensureExperiment, ensureExperimentImpl } from "./ensureExperiment.js";
export {
  logExperimentResults,
  logExperimentResultsImpl,
} from "./logExperimentResults.js";
export {
  summarizeExperiment,
  summarizeExperimentImpl,
} from "./summarizeExperiment.js";
export { gateExperiment, gateExperimentImpl } from "./gateExperiment.js";
export { addFeedback, addFeedbackImpl } from "./addFeedback.js";
export {
  getReviewProgress,
  getReviewProgressImpl,
} from "./getReviewProgress.js";
export { awaitReview, awaitReviewImpl } from "./awaitReview.js";
