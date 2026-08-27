import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ElevenLabsDeps } from "./client.js";
import { ELEVENLABS_READ_RETRY } from "./retry.js";
import type { ExportDubbingInput, ExportDubbingResult } from "./types.js";

/**
 * Raw implementation of elevenlabs.exportDubbing. Downloads the dubbed track for
 * one target language and delivers it as bounded media (signed PUT destination
 * or inline base64). A read: safe to retry because the export is convergent —
 * re-fetching the same completed track produces the same bytes.
 */
export async function exportDubbingImpl(
  ctx: TaskContext,
  input: ExportDubbingInput,
  deps: ElevenLabsDeps = defaultDeps,
): Promise<ExportDubbingResult> {
  return { media: await deps.elevenlabs.exportDubbing(input) };
}

/** Download a completed dub track as bounded media. */
export const exportDubbing = task(
  { name: "elevenlabs.exportDubbing", retry: ELEVENLABS_READ_RETRY },
  exportDubbingImpl,
);
