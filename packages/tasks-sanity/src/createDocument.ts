import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { CreateDocumentInput, SanityDocument } from "./types.js";

/**
 * Raw implementation of sanity.createDocument. Defaults to `createOrReplace`,
 * which is idempotent under SANITY_RETRY. `createIfNotExists` is also idempotent.
 * A bare `create` is not, so it requires a caller-supplied `_id` to keep the
 * operation identifiable across a replay (ADR-0018) — prefer `createIfNotExists`
 * or `createOrReplace` when you want at-most-once semantics.
 */
export async function createDocumentImpl(
  ctx: TaskContext,
  input: CreateDocumentInput,
  deps: SanityDeps = defaultDeps,
): Promise<SanityDocument> {
  const mode = input.mode ?? "createOrReplace";
  if (typeof input.document._type !== "string" || input.document._type === "") {
    throw new Error("sanity.createDocument requires the document to include a string `_type`.");
  }
  if (mode === "create" && typeof input.document._id !== "string") {
    throw new Error(
      "sanity.createDocument with mode 'create' requires a caller-supplied `_id` so the " +
        "write stays identifiable under retry; use 'createOrReplace' or 'createIfNotExists' otherwise.",
    );
  }
  return deps.sanity.create(input.document, mode);
}

/** Create (or replace) a document in the Content Lake. */
export const createDocument = task(
  { name: "sanity.createDocument", retry: SANITY_RETRY },
  createDocumentImpl,
);
