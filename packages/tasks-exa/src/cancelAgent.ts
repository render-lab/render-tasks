import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_CANCEL_RETRY } from "./retry.js";
import type { CancelAgentInput, CancelAgentResult } from "./types.js";

/**
 * Raw implementation of exa.cancelAgent — a thin typed delegation. The port
 * normalizes an already-terminal or missing run to a cancelled result, so this
 * retries freely (EXA_CANCEL_RETRY).
 */
export async function cancelAgentImpl(
  ctx: TaskContext,
  input: CancelAgentInput,
  deps: ExaDeps = defaultDeps,
): Promise<CancelAgentResult> {
  return deps.exa.cancelAgent(input.runId);
}

/** Cancel an agent run, idempotent to a terminal result. */
export const cancelAgent = task(
  { name: "exa.cancelAgent", retry: EXA_CANCEL_RETRY },
  cancelAgentImpl,
);
