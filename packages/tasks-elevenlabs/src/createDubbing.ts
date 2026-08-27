import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_NO_RETRY } from "./retry.js";
import type { CreateDubbingInput, CreateDubbingResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.createDubbing. Triggers a dubbing job and
 * returns its ID and current status. Zero durable retries (ELEVENLABS_NO_RETRY):
 * a replay would start a duplicate billable job.
 */
export async function createDubbingImpl(
  ctx: TaskContext,
  input: CreateDubbingInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<CreateDubbingResult> {
  const dubbing = await deps.elevenlabs.createDubbing(input);
  return { dubbingId: dubbing.dubbingId, status: dubbing.status };
}

/** Start dubbing a source into a target language. */
export const createDubbing = task(
  { name: "elevenlabs.createDubbing", retry: ELEVENLABS_NO_RETRY },
  createDubbingImpl,
);
