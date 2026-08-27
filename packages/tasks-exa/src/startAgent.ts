import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_CREATE_RETRY } from "./retry.js";
import type { AgentRunRef, StartAgentInput } from "./types.js";

/**
 * Raw implementation of exa.startAgent. Zero retries (EXA_CREATE_RETRY): an
 * agent run has no stable recoverable identity, so a retried start would spawn a
 * second run. The durable task still records the single attempt.
 */
export async function startAgentImpl(
  ctx: TaskContext,
  input: StartAgentInput,
  deps: ExaDeps = defaultDeps,
): Promise<AgentRunRef> {
  return deps.exa.startAgent(input);
}

/** Start an async Exa agent research run. */
export const startAgent = task(
  { name: "exa.startAgent", retry: EXA_CREATE_RETRY },
  startAgentImpl,
);
