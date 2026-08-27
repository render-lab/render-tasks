import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_NO_RETRY } from "./retry.js";
import type { CloneVoiceInput, CloneVoiceResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.cloneVoice. Rejects an empty sample list
 * before any SDK call — an instant voice clone needs at least one audio sample.
 * Zero durable retries (ELEVENLABS_NO_RETRY): a replay could create a duplicate
 * voice and charge again.
 */
export async function cloneVoiceImpl(
  ctx: TaskContext,
  input: CloneVoiceInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<CloneVoiceResult> {
  if (input.samples.length === 0) {
    throw new Error("cloneVoice requires at least one audio sample.");
  }
  return { voice: await deps.elevenlabs.cloneVoice(input) };
}

/** Create an instant voice clone from audio samples. */
export const cloneVoice = task(
  { name: "elevenlabs.cloneVoice", retry: ELEVENLABS_NO_RETRY },
  cloneVoiceImpl,
);
