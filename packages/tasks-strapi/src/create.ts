import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StrapiDeps } from "./client.js";
import { STRAPI_NO_RETRY } from "./retry.js";
import type { CreateInput, WriteResult } from "./types.js";

/**
 * Raw implementation of strapi.create. Creates a new document; Strapi assigns a
 * fresh `documentId`. Registered with STRAPI_NO_RETRY because a retried create
 * after a lost response would make a duplicate (ADR-0018) — to make creation
 * replay-safe, look up by a natural key first or use strapi.update on a known id.
 */
export async function createImpl(
  ctx: TaskContext,
  input: CreateInput,
  deps: StrapiDeps = defaultDeps,
): Promise<WriteResult> {
  if (input.pluralApiId.trim() === "") {
    throw new Error("strapi.create requires a nonempty pluralApiId.");
  }
  return deps.strapi.create(input);
}

/** Create a document in a collection type. */
export const create = task({ name: "strapi.create", retry: STRAPI_NO_RETRY }, createImpl);
