import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_AWAIT_RETRY } from "./retry.js";
import type { AwaitWebsetInput, WebsetDTO } from "./types.js";

/**
 * Raw implementation of exa.awaitWebset. Poll-by-throwing: throw a progress
 * error for every non-`idle` status (`pending`/`running`/`paused`) so the
 * fixed-interval durable retry re-polls; return only the idle Webset. Status
 * handling is exhaustive.
 */
export async function awaitWebsetImpl(
  ctx: TaskContext,
  input: AwaitWebsetInput,
  deps: ExaDeps = defaultDeps,
): Promise<WebsetDTO> {
  const webset = await deps.exa.getWebset(input.websetId);
  switch (webset.status) {
    case "idle":
      return webset;
    case "pending":
    case "running":
    case "paused":
      throw new Error(`Exa Webset ${input.websetId} is ${webset.status}.`);
    default: {
      const exhaustive: never = webset.status;
      throw new Error(`Unknown Exa Webset status: ${exhaustive}`);
    }
  }
}

/** Block until a Webset becomes idle. */
export const awaitWebset = task(
  { name: "exa.awaitWebset", retry: EXA_AWAIT_RETRY },
  awaitWebsetImpl,
);
