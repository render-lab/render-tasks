import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_IDEMPOTENT_WRITE_RETRY } from "./retry.js";
import type { CreateWebsetInput, WebsetDTO } from "./types.js";

/**
 * Raw implementation of exa.createWebset. Requires a non-blank `externalId`:
 * it is the stable recoverable identity that lets the idempotent-write retry
 * (EXA_IDEMPOTENT_WRITE_RETRY) converge — the port recovers a duplicate create by
 * reading that external ID back rather than failing.
 */
export async function createWebsetImpl(
  ctx: TaskContext,
  input: CreateWebsetInput,
  deps: ExaDeps = defaultDeps,
): Promise<WebsetDTO> {
  if (input.externalId.trim().length === 0) {
    throw new Error(
      "exa.createWebset requires a non-blank externalId to recover duplicate creates.",
    );
  }
  return deps.exa.createWebset(input);
}

/** Create a Webset, idempotent by the caller's externalId. */
export const createWebset = task(
  { name: "exa.createWebset", retry: EXA_IDEMPOTENT_WRITE_RETRY },
  createWebsetImpl,
);
