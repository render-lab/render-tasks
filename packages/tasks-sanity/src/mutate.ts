import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { MutateInput, MutateResult } from "./types.js";

/**
 * Raw implementation of sanity.mutate. Submits a raw transaction of mutations
 * (create/createOrReplace/createIfNotExists/patch/delete) applied atomically in
 * one request — the full-fidelity power task the ergonomic write tasks wrap.
 *
 * Retry-safety is the caller's responsibility: a transaction built only from
 * idempotent mutations (createOrReplace, createIfNotExists, delete, set/unset
 * patches) is safe to replay under SANITY_RETRY; a bare `create` or an `inc`
 * patch is not.
 */
export async function mutateImpl(
  ctx: TaskContext,
  input: MutateInput,
  deps: SanityDeps = defaultDeps,
): Promise<MutateResult> {
  if (input.mutations.length === 0) {
    throw new Error("sanity.mutate requires at least one mutation.");
  }
  return deps.sanity.mutate(input.mutations);
}

/** Apply a raw transaction of mutations atomically. */
export const mutate = task({ name: "sanity.mutate", retry: SANITY_RETRY }, mutateImpl);
