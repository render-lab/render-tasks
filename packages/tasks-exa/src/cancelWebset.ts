import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_CANCEL_RETRY } from "./retry.js";
import type { CancelWebsetInput, CancelWebsetResult } from "./types.js";

/**
 * Raw implementation of exa.cancelWebset — a thin typed delegation. The port
 * normalizes an already-idle or missing Webset to a cancelled result, so this
 * retries freely (EXA_CANCEL_RETRY).
 */
export async function cancelWebsetImpl(
  ctx: TaskContext,
  input: CancelWebsetInput,
  deps: ExaDeps = defaultDeps,
): Promise<CancelWebsetResult> {
  return deps.exa.cancelWebset(input.websetId);
}

/** Cancel a Webset's running searches, idempotent to idle. */
export const cancelWebset = task(
  { name: "exa.cancelWebset", retry: EXA_CANCEL_RETRY },
  cancelWebsetImpl,
);
