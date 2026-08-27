import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_CANCEL_RETRY } from "./retry.js";
import type { DeleteWebsetInput, DeleteWebsetResult } from "./types.js";

/**
 * Raw implementation of exa.deleteWebset — a thin typed delegation. The port
 * normalizes an already-deleted or missing Webset to `deleted: true`, so this
 * retries freely (EXA_CANCEL_RETRY).
 */
export async function deleteWebsetImpl(
  ctx: TaskContext,
  input: DeleteWebsetInput,
  deps: ExaDeps = defaultDeps,
): Promise<DeleteWebsetResult> {
  return deps.exa.deleteWebset(input.websetId);
}

/** Delete a Webset, idempotent to an already-gone resource. */
export const deleteWebset = task(
  { name: "exa.deleteWebset", retry: EXA_CANCEL_RETRY },
  deleteWebsetImpl,
);
