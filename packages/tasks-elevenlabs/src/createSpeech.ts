import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_NO_RETRY } from "./retry.js";
import type { CreateSpeechInput, CreateSpeechResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.createSpeech. Delegates delivery (signed PUT
 * destination or bounded inline base64) to the port. Zero durable retries
 * (ELEVENLABS_NO_RETRY): a replay would re-charge for generation.
 */
export async function createSpeechImpl(
  ctx: TaskContext,
  input: CreateSpeechInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<CreateSpeechResult> {
  return { media: await deps.elevenlabs.createSpeech(input) };
}

/** Synthesize speech from text and deliver bounded media. */
export const createSpeech = task(
  { name: "elevenlabs.createSpeech", retry: ELEVENLABS_NO_RETRY },
  createSpeechImpl,
);
