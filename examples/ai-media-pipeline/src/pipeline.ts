import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { awaitPrediction, createPrediction } from "@render-lab/tasks-replicate";
import { uploadAsset } from "@render-lab/tasks-cloudinary";
import { createSpeech } from "@render-lab/tasks-elevenlabs";
import { loadConfig, type AiMediaPipelineInput } from "./config.js";

export type { AiMediaPipelineInput } from "./config.js";

/**
 * The pipeline returns only stable identifiers and the two durable Cloudinary
 * URLs. It deliberately never returns or logs the Replicate prediction output
 * object (temporary URLs, logs) or the base64 narration bytes — those stay
 * inside the workflow so a result never leaks a large payload or a short-lived
 * link (ADR-0021).
 */
export interface AiMediaPipelineResult {
  predictionId: string;
  cloudinaryAsset: {
    publicId: string;
    secureUrl: string;
  };
  narration: {
    publicId: string;
    secureUrl: string;
  };
}

/**
 * media.runAiMediaPipeline — the demo workflow. Composes three vendor packs
 * into one durable media pipeline that passes only bounded JSON between
 * vendors:
 *
 *   1. replicate.createPrediction  start an async image generation (zero retry)
 *   2. replicate.awaitPrediction   poll to terminal success via fixed interval
 *   3. cloudinary.uploadAsset      stream the temporary image URL into storage
 *   4. elevenlabs.createSpeech     synthesize a short narration as bounded base64
 *   5. cloudinary.uploadAsset      persist the narration as a validated data URI
 *
 * The Replicate image crosses to Cloudinary as a URL reference (never
 * downloaded into the workflow). The ElevenLabs narration crosses as bounded
 * inline base64 (<= 1 MiB), converted to a validated data URI before Cloudinary
 * stores it. Each `await` on a wrapped task is a durable chained run carrying
 * that pack's retry policy.
 */
export async function runAiMediaPipelineImpl(
  ctx: TaskContext,
  input: AiMediaPipelineInput = {},
): Promise<AiMediaPipelineResult> {
  const config = loadConfig(input);

  // 1) Start the async image prediction. createPrediction is zero-retry: a
  //    replay would spawn a second billable prediction.
  const created = await ctx.run(createPrediction, {
    version: config.predictionVersion,
    input: { prompt: config.prompt },
  });
  const predictionId = created.prediction.predictionId;

  // 2) Wait for terminal success. awaitPrediction throws on running/failed/
  //    canceled, so we only continue on `succeeded`.
  const completed = await ctx.run(awaitPrediction, { predictionId });

  // 3) Require an HTTPS output media URL; never trust an empty or non-HTTPS
  //    result even when the prediction reports success.
  const outputMedia = completed.prediction.outputMedia[0];
  if (!outputMedia || !outputMedia.url.startsWith("https://")) {
    throw new Error(
      `Prediction ${predictionId} succeeded without an HTTPS output media URL.`,
    );
  }

  // 4) Persist the generated image by streaming the temporary URL into
  //    Cloudinary under the deterministic image public id.
  const imageAsset = await ctx.run(uploadAsset, {
    publicId: config.assetPublicId,
    resourceType: "image",
    source: { kind: "url", url: outputMedia.url },
  });

  // 5) Synthesize a short narration as bounded inline base64.
  const narration = await ctx.run(createSpeech, {
    text: config.narration,
    voiceId: config.voiceId,
  });
  if (
    narration.media.kind !== "base64" ||
    narration.media.metadata.byteCount === null
  ) {
    throw new Error(
      "ElevenLabs narration must be a bounded base64 result within the 1 MiB " +
        "inline limit. Provide a signed PUT destination for larger audio.",
    );
  }

  // 6) Convert the bounded base64 to a validated data URI and persist it.
  //    Cloudinary classifies audio assets under resourceType "video".
  const { contentType, byteCount } = narration.media.metadata;
  const narrationAsset = await ctx.run(uploadAsset, {
    publicId: config.narrationPublicId,
    resourceType: "video",
    source: {
      kind: "dataUri",
      dataUri: `data:${contentType};base64,${narration.media.base64}`,
      contentType,
      byteCount,
    },
  });

  return {
    predictionId,
    cloudinaryAsset: {
      publicId: imageAsset.asset.publicId,
      secureUrl: imageAsset.asset.secureUrl,
    },
    narration: {
      publicId: narrationAsset.asset.publicId,
      secureUrl: narrationAsset.asset.secureUrl,
    },
  };
}

/**
 * media.runAiMediaPipeline — wrapped durable task. Importing this module
 * registers it and, transitively, every replicate.*, cloudinary.*, and
 * elevenlabs.* task it composes into the shared TaskRegistry.
 */
export const runAiMediaPipeline = task(
  { name: "media.runAiMediaPipeline" },
  (ctx: TaskContext, input: AiMediaPipelineInput = {}) => runAiMediaPipelineImpl(ctx, input),
);
