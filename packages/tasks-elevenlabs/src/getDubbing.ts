import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_READ_RETRY } from "./retry.js";
import type { GetDubbingInput, GetDubbingResult } from "./types.js";

/** Raw implementation of elevenlabs.getDubbing — read a dubbing job's metadata. */
export async function getDubbingImpl(
  ctx: TaskContext,
  input: GetDubbingInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<GetDubbingResult> {
  return { dubbing: await deps.elevenlabs.getDubbing(input.dubbingId) };
}

/** Fetch the current metadata for a dubbing job. */
export const getDubbing = task(
  { name: "elevenlabs.getDubbing", retry: ELEVENLABS_READ_RETRY },
  getDubbingImpl,
);
