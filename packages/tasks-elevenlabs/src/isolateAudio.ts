import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_NO_RETRY } from "./retry.js";
import type { IsolateAudioInput, IsolateAudioResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.isolateAudio. Strips background noise from a
 * bounded source and delivers the isolated voice as bounded media. Zero durable
 * retries (ELEVENLABS_NO_RETRY): a replay would re-charge for processing.
 */
export async function isolateAudioImpl(
  ctx: TaskContext,
  input: IsolateAudioInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<IsolateAudioResult> {
  return { media: await deps.elevenlabs.isolateAudio(input) };
}

/** Remove background noise, isolating the voice track. */
export const isolateAudio = task(
  { name: "elevenlabs.isolateAudio", retry: ELEVENLABS_NO_RETRY },
  isolateAudioImpl,
);
