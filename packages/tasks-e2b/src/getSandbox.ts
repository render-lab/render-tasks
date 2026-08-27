import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_READ_RETRY } from "./retry.js";
import type { SandboxDTO, SandboxIdInput } from "./types.js";

/**
 * Raw implementation of e2b.getSandbox. A thin, side-effect-free read: the port
 * maps the vendor `SandboxInfo` (with its `Date` fields) into the JSON DTO.
 */
export async function getSandboxImpl(
  ctx: TaskContext,
  input: SandboxIdInput,
  deps: E2BDeps = defaultDeps,
): Promise<SandboxDTO> {
  return deps.e2b.getSandbox(input.sandboxId);
}

/** Fetch the current JSON state of a sandbox by id. */
export const getSandbox = task(
  { name: "e2b.getSandbox", retry: E2B_READ_RETRY },
  getSandboxImpl,
);
