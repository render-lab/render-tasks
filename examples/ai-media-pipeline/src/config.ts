/**
 * Overrides accepted per run; anything omitted falls back to env, then to a
 * nonsecret default. Secrets (Replicate token, Cloudinary keys, ElevenLabs key)
 * are NOT resolved here — each vendor pack reads its own credential lazily on
 * first task call (ADR-0007). This config only carries the nonsecret shape of a
 * run: prompt, narration text, model version, voice id, and the deterministic
 * Cloudinary public ids.
 */
export interface AiMediaPipelineInput {
  prompt?: string;
  narration?: string;
  predictionVersion?: string;
  voiceId?: string;
  assetPublicId?: string;
  narrationPublicId?: string;
}

export interface AiMediaPipelineConfig {
  prompt: string;
  narration: string;
  predictionVersion: string;
  voiceId: string;
  assetPublicId: string;
  narrationPublicId: string;
}

const DEFAULT_PROMPT = "A lunar greenhouse at dawn, cinematic lighting";
const DEFAULT_NARRATION = "A greenhouse on the Moon.";
const DEFAULT_ASSET_PUBLIC_ID = "ai-media-pipeline/generated-image";

/**
 * Resolve run config from per-run overrides, then environment, then nonsecret
 * defaults.
 *
 * `predictionVersion` and `voiceId` are nonsecret but have no universal
 * default, so they must come from the input or the environment. The two
 * Cloudinary public ids are deterministic: a retried run converges on the same
 * asset instead of creating a duplicate. The narration public id defaults to
 * the image public id with a `-narration` suffix.
 */
export function loadConfig(
  input: AiMediaPipelineInput = {},
  env: NodeJS.ProcessEnv = process.env,
): AiMediaPipelineConfig {
  const predictionVersion =
    input.predictionVersion ?? env.REPLICATE_PREDICTION_VERSION;
  if (!predictionVersion) {
    throw new Error(
      "No Replicate prediction version configured. Set REPLICATE_PREDICTION_VERSION " +
        "or pass { predictionVersion } to media.runAiMediaPipeline.",
    );
  }
  const voiceId = input.voiceId ?? env.ELEVENLABS_VOICE_ID;
  if (!voiceId) {
    throw new Error(
      "No ElevenLabs voice configured. Set ELEVENLABS_VOICE_ID or pass { voiceId } " +
        "to media.runAiMediaPipeline.",
    );
  }
  const assetPublicId =
    input.assetPublicId ?? env.PIPELINE_ASSET_PUBLIC_ID ?? DEFAULT_ASSET_PUBLIC_ID;
  const narrationPublicId =
    input.narrationPublicId ??
    env.PIPELINE_NARRATION_PUBLIC_ID ??
    `${assetPublicId}-narration`;
  return {
    prompt: input.prompt ?? env.PIPELINE_PROMPT ?? DEFAULT_PROMPT,
    narration: input.narration ?? env.PIPELINE_NARRATION ?? DEFAULT_NARRATION,
    predictionVersion,
    voiceId,
    assetPublicId,
    narrationPublicId,
  };
}
