import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_NO_RETRY } from "./retry.js";
import type { AssetDTO, PublishAssetInput } from "./types.js";

/**
 * Raw implementation of contentful.publishAsset. Publishes an asset at a known
 * `version`. Registered with CONTENTFUL_NO_RETRY because publish consumes and
 * bumps the version — re-read the asset and re-issue on a 409. The asset must be
 * fully processed first, or Contentful rejects the publish.
 */
export async function publishAssetImpl(
  ctx: TaskContext,
  input: PublishAssetInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<AssetDTO> {
  if (input.id.trim() === "") {
    throw new Error("contentful.publishAsset requires a nonempty id.");
  }
  return deps.contentful.publishAsset(input);
}

/** Publish an asset at a known version. */
export const publishAsset = task(
  { name: "contentful.publishAsset", retry: CONTENTFUL_NO_RETRY },
  publishAssetImpl,
);
