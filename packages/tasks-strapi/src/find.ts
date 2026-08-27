import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StrapiDeps } from "./client.js";
import { STRAPI_RETRY } from "./retry.js";
import type { FindInput, FindResult } from "./types.js";

/**
 * Raw implementation of strapi.find. Lists documents in a collection with
 * qs-style filters/sort/pagination/populate; use `query.status` to select the
 * draft or published version. A read, so replay under STRAPI_RETRY is safe.
 */
export async function findImpl(
  ctx: TaskContext,
  input: FindInput,
  deps: StrapiDeps = defaultDeps,
): Promise<FindResult> {
  if (input.pluralApiId.trim() === "") {
    throw new Error("strapi.find requires a nonempty pluralApiId.");
  }
  return deps.strapi.find(input);
}

/** List documents in a collection type. */
export const find = task({ name: "strapi.find", retry: STRAPI_RETRY }, findImpl);
