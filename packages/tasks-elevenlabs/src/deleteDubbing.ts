import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_READ_RETRY } from "./retry.js";
import type { DeleteDubbingInput, DeleteDubbingResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.deleteDubbing. Idempotent cleanup: the port
 * normalizes a missing or already-deleted job (404) to success, so the read
 * retry converges rather than failing on a replay. There is no cancel endpoint
 * in this surface — deleteDubbing is the cleanup path.
 */
export async function deleteDubbingImpl(
  ctx: TaskContext,
  input: DeleteDubbingInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<DeleteDubbingResult> {
  await deps.elevenlabs.deleteDubbing(input.dubbingId);
  return { dubbingId: input.dubbingId, deleted: true };
}

/** Delete a dubbing job; already-gone is treated as success. */
export const deleteDubbing = task(
  { name: "elevenlabs.deleteDubbing", retry: ELEVENLABS_READ_RETRY },
  deleteDubbingImpl,
);
