import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_NO_RETRY } from "./retry.js";
import type { TransformVoiceInput, TransformVoiceResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.transformVoice. Speech-to-speech: the port
 * fetches/decodes the bounded source, converts it, and delivers bounded output.
 * Zero durable retries (ELEVENLABS_NO_RETRY): a replay would re-charge.
 */
export async function transformVoiceImpl(
  ctx: TaskContext,
  input: TransformVoiceInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<TransformVoiceResult> {
  return { media: await deps.elevenlabs.transformVoice(input) };
}

/** Re-voice source audio and deliver bounded media. */
export const transformVoice = task(
  { name: "elevenlabs.transformVoice", retry: ELEVENLABS_NO_RETRY },
  transformVoiceImpl,
);
