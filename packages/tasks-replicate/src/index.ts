// @render-lab/tasks-replicate — durable Replicate tasks.
//
// Importing this module registers the replicate.* tasks (createPrediction,
// getPrediction, awaitPrediction, cancelPrediction, createTraining,
// getTraining, awaitTraining, cancelTraining, uploadFile, getFile, deleteFile,
// getModel) with the Workflows TaskRegistry as a side effect. The `./webhooks`
// subpath is registration-free and is NOT re-exported here (ADR-0017).

export * from "./types.js";
export {
  replicateSdkPort,
  defaultDeps,
  type ReplicatePort,
  type ReplicateDeps,
  type ReplicateSdkPortOptions,
} from "./client.js";
export {
  REPLICATE_READ_RETRY,
  REPLICATE_NO_RETRY,
  REPLICATE_AWAIT_PREDICTION_RETRY,
  REPLICATE_AWAIT_TRAINING_RETRY,
} from "./retry.js";
export { createPrediction, createPredictionImpl } from "./createPrediction.js";
export { getPrediction, getPredictionImpl } from "./getPrediction.js";
export { awaitPrediction, awaitPredictionImpl } from "./awaitPrediction.js";
export { cancelPrediction, cancelPredictionImpl } from "./cancelPrediction.js";
export { createTraining, createTrainingImpl } from "./createTraining.js";
export { getTraining, getTrainingImpl } from "./getTraining.js";
export { awaitTraining, awaitTrainingImpl } from "./awaitTraining.js";
export { cancelTraining, cancelTrainingImpl } from "./cancelTraining.js";
export { uploadFile, uploadFileImpl } from "./uploadFile.js";
export { getFile, getFileImpl } from "./getFile.js";
export { deleteFile, deleteFileImpl } from "./deleteFile.js";
export { getModel, getModelImpl } from "./getModel.js";
