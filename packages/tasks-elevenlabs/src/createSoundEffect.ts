import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_NO_RETRY } from "./retry.js";
import type {
  CreateSoundEffectInput,
  CreateSoundEffectResult,
} from "./types.js";

/**
 * Raw implementation of elevenlabs.createSoundEffect. Text-to-sound-effect
 * generation delivered as bounded media. Zero durable retries
 * (ELEVENLABS_NO_RETRY): a replay would re-charge for generation.
 */
export async function createSoundEffectImpl(
  ctx: TaskContext,
  input: CreateSoundEffectInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<CreateSoundEffectResult> {
  return { media: await deps.elevenlabs.createSoundEffect(input) };
}

/** Generate a sound effect from a text prompt. */
export const createSoundEffect = task(
  { name: "elevenlabs.createSoundEffect", retry: ELEVENLABS_NO_RETRY },
  createSoundEffectImpl,
);
