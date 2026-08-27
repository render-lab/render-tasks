import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_AWAIT_DUBBING_RETRY } from "./retry.js";
import type { AwaitDubbingInput, AwaitDubbingResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.awaitDubbing. Poll-by-throwing: throw a
 * progress error while the job is still `queued`/`dubbing` so the fixed-interval
 * durable retry re-polls; throw a terminal error for `failed` so a failure is
 * never retried as ordinary progress; return only the `dubbed` state. Status
 * handling is exhaustive over DubbingStatus.
 */
export async function awaitDubbingImpl(
  ctx: TaskContext,
  input: AwaitDubbingInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<AwaitDubbingResult> {
  const dubbing = await deps.elevenlabs.getDubbing(input.dubbingId);
  switch (dubbing.status) {
    case "dubbed":
      return { dubbing };
    case "queued":
      throw new Error(`Dubbing ${input.dubbingId} is still queued.`);
    case "dubbing":
      throw new Error(`Dubbing ${input.dubbingId} is still dubbing.`);
    case "failed":
      throw new Error(
        `Dubbing ${input.dubbingId} failed: ${dubbing.error ?? "unknown error"}`,
      );
    default: {
      const exhaustive: never = dubbing.status;
      throw new Error(`Unhandled dubbing status: ${exhaustive}`);
    }
  }
}

/** Block until a dubbing job completes, or throw on failure. */
export const awaitDubbing = task(
  { name: "elevenlabs.awaitDubbing", retry: ELEVENLABS_AWAIT_DUBBING_RETRY },
  awaitDubbingImpl,
);
