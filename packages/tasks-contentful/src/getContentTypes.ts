import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_RETRY } from "./retry.js";
import type { ContentTypeCollection, GetContentTypesInput } from "./types.js";

/**
 * Raw implementation of contentful.getContentTypes. Lists the space's content
 * types (the content model) via the Management API, so a workflow can discover
 * field ids/types before reading or writing entries. A read, so replay under
 * CONTENTFUL_RETRY is safe.
 */
export async function getContentTypesImpl(
  ctx: TaskContext,
  input: GetContentTypesInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<ContentTypeCollection> {
  return deps.contentful.getContentTypes(input);
}

/** List the content model (Management API). */
export const getContentTypes = task(
  { name: "contentful.getContentTypes", retry: CONTENTFUL_RETRY },
  getContentTypesImpl,
);
