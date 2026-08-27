import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { boundedBinary, boundedText } from "@render-lab/tasks-core";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_NO_RETRY } from "./retry.js";
import type {
  CodeArtifactDTO,
  RunCodeInput,
  RunCodeResult,
} from "./types.js";

/** Default per-stream cap for code stdout/stderr and the error traceback. */
const DEFAULT_MAX_OUTPUT_BYTES = 65_536;
/** Default aggregate cap across all textual code results. */
const DEFAULT_MAX_RESULT_BYTES = 262_144;
/** Default per-image cap for a single PNG/JPEG artifact. */
const DEFAULT_MAX_ARTIFACT_BYTES = 524_288;
/** Default code wall-clock timeout. */
const DEFAULT_TIMEOUT_MS = 60_000;

/**
 * Raw implementation of e2b.runCode. Executes the code exactly once
 * (E2B_NO_RETRY) and maps only text results and PNG/JPEG image artifacts —
 * richer representations without a text form are dropped at the port. Textual
 * results share the `maxResultBytes` budget; stdout, stderr, and the error
 * traceback are each bounded; an image above `maxArtifactBytes` is rejected
 * (all-or-nothing binary) with guidance to persist it in the sandbox instead.
 */
export async function runCodeImpl(
  ctx: TaskContext,
  input: RunCodeInput,
  deps: E2BDeps = defaultDeps,
): Promise<RunCodeResult> {
  const maxOutputBytes = input.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const maxResultBytes = input.maxResultBytes ?? DEFAULT_MAX_RESULT_BYTES;
  const maxArtifactBytes = input.maxArtifactBytes ?? DEFAULT_MAX_ARTIFACT_BYTES;

  const raw = await deps.e2b.runCode({
    ...input,
    timeoutMs: input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });

  // Split the textual-result budget evenly so the aggregate stays under
  // maxResultBytes regardless of how many result cells the execution produced.
  const perResult = raw.textResults.length
    ? Math.max(1, Math.floor(maxResultBytes / raw.textResults.length))
    : maxResultBytes;
  const textResults = raw.textResults.map((text) => boundedText(text, perResult));

  const artifacts: CodeArtifactDTO[] = raw.artifacts.map((artifact, index) => {
    if (artifact.bytes.byteLength > maxArtifactBytes) {
      throw new Error(
        `Code artifact ${index} is ${artifact.bytes.byteLength} bytes, above the maxArtifactBytes limit of ${maxArtifactBytes}. ` +
          `Write it to a sandbox file and read it back with e2b.readFile, or use an external signed destination.`,
      );
    }
    return {
      index,
      content: boundedBinary(artifact.bytes, artifact.contentType, maxArtifactBytes),
    };
  });

  return {
    sandboxId: input.sandboxId,
    executionCount: raw.executionCount,
    textResults,
    artifacts,
    stdout: boundedText(raw.stdout, maxOutputBytes),
    stderr: boundedText(raw.stderr, maxOutputBytes),
    error: raw.error
      ? {
          name: raw.error.name,
          value: raw.error.value,
          traceback: boundedText(raw.error.traceback, maxOutputBytes),
        }
      : null,
  };
}

/** Execute code in a sandbox, once, with bounded text and images. */
export const runCode = task(
  { name: "e2b.runCode", retry: E2B_NO_RETRY },
  runCodeImpl,
);
