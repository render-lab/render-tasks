// Entry point for the ai-media-pipeline Workflow service.
//
// Importing ./pipeline registers media.runAiMediaPipeline AND, transitively,
// every task it composes — replicate.createPrediction/awaitPrediction,
// cloudinary.uploadAsset, elevenlabs.createSpeech — because each package calls
// task(...) at module load. All register into the one shared @renderinc/sdk
// TaskRegistry (the peerDependency guarantees a single copy), so subtask
// dispatch by name works across packages.
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import "./pipeline.js";

// Zero-dep smoke task, handy for verifying the service is live.
task({ name: "system.ping" }, function ping(ctx: TaskContext): string {
  return "pong";
});
