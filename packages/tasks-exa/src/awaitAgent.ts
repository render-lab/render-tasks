import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_AWAIT_RETRY } from "./retry.js";
import type { AgentResult, AwaitAgentInput } from "./types.js";

/**
 * Raw implementation of exa.awaitAgent. Poll-by-throwing: throw a progress error
 * while the run is still `queued`/`running` so the fixed-interval durable retry
 * re-polls; throw the vendor error for `failed`/`cancelled` so a failure is never
 * retried as ordinary progress; return only the completed result. Status
 * handling is exhaustive.
 */
export async function awaitAgentImpl(
  ctx: TaskContext,
  input: AwaitAgentInput,
  deps: ExaDeps = defaultDeps,
): Promise<AgentResult> {
  const run = await deps.exa.getAgent(input.runId, input.maxOutputBytes);
  switch (run.status) {
    case "queued":
    case "running":
      throw new Error(`Exa agent ${input.runId} is still ${run.status}.`);
    case "completed":
      return run;
    case "failed":
    case "cancelled":
      throw new Error(run.error);
    default: {
      const unexpected: never = run;
      return unexpected;
    }
  }
}

/** Block until an agent run completes, or throw on failure. */
export const awaitAgent = task(
  { name: "exa.awaitAgent", retry: EXA_AWAIT_RETRY },
  awaitAgentImpl,
);
