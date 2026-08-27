import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_READ_RETRY } from "./retry.js";
import type { DeleteVoiceInput, DeleteVoiceResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.deleteVoice. Idempotent: the port normalizes
 * an already-missing voice (404) to success, so the read retry converges rather
 * than failing on a replay.
 */
export async function deleteVoiceImpl(
  ctx: TaskContext,
  input: DeleteVoiceInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<DeleteVoiceResult> {
  await deps.elevenlabs.deleteVoice(input.voiceId);
  return { voiceId: input.voiceId, deleted: true };
}

/** Delete a voice; already-removed is treated as success. */
export const deleteVoice = task(
  { name: "elevenlabs.deleteVoice", retry: ELEVENLABS_READ_RETRY },
  deleteVoiceImpl,
);
