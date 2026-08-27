import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { PatchDocumentInput, SanityDocument } from "./types.js";

/**
 * Raw implementation of sanity.patchDocument. Applies a targeted patch
 * (`set`/`setIfMissing`/`unset`/`inc`/`dec`) to one document and returns the
 * updated document. `set`/`setIfMissing`/`unset` are idempotent; `inc`/`dec` are
 * not, so pass `ifRevisionId` for optimistic locking when replay-safety matters.
 */
export async function patchDocumentImpl(
  ctx: TaskContext,
  input: PatchDocumentInput,
  deps: SanityDeps = defaultDeps,
): Promise<SanityDocument> {
  const hasOp =
    input.set !== undefined ||
    input.setIfMissing !== undefined ||
    input.unset !== undefined ||
    input.inc !== undefined ||
    input.dec !== undefined;
  if (!hasOp) {
    throw new Error(
      "sanity.patchDocument requires at least one of set/setIfMissing/unset/inc/dec.",
    );
  }
  return deps.sanity.patch(input);
}

/** Apply a targeted patch to a single document. */
export const patchDocument = task(
  { name: "sanity.patchDocument", retry: SANITY_RETRY },
  patchDocumentImpl,
);
