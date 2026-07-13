// JSON-serializable DTOs for the cloudinary.* tasks (ADR-0003).
//
// Nothing here is a Cloudinary SDK type. The vendor `UploadApiResponse`,
// `ResourceApiResponse`, and friends are flattened into these plain objects in
// `client.ts` before they cross a task boundary. Media inputs arrive as the
// vendor-neutral `MediaSource` from `@render-lab/media-contract`, never as a
// local file path or an unbounded remote URL the vendor SDK would fetch.

import type { MediaSource } from "@render-lab/media-contract";

/** Cloudinary asset storage class. `raw` covers non-image, non-video files. */
export type CloudinaryResourceType = "image" | "video" | "raw";

/** Cloudinary delivery type (the SDK calls this `type`). */
export type CloudinaryDeliveryType = "upload" | "private" | "authenticated";

/** A stored Cloudinary asset, flattened to JSON-safe fields. */
export interface CloudinaryAssetDTO {
  assetId: string;
  publicId: string;
  version: number;
  resourceType: CloudinaryResourceType;
  deliveryType: CloudinaryDeliveryType;
  format: string | null;
  contentType: string | null;
  byteCount: number;
  width: number | null;
  height: number | null;
  secureUrl: string;
  tags: string[];
  context: Record<string, string>;
  createdAt: string;
}

/**
 * Identifies an asset. `publicId` is deterministic and caller-chosen so upload
 * and rename can be convergent (find-or-create / already-renamed = success).
 */
export interface CloudinaryAssetRef {
  publicId: string;
  resourceType?: CloudinaryResourceType;
  deliveryType?: CloudinaryDeliveryType;
}

/** One eager transformation: the transformation string and its delivery URL. */
export interface TransformationDTO {
  transformation: string;
  secureUrl: string | null;
}

export interface UploadAssetInput extends CloudinaryAssetRef {
  source: MediaSource;
  maxSourceBytes?: number;
  folder?: string;
  tags?: string[];
  context?: Record<string, string>;
}

export interface UploadLargeAssetInput extends UploadAssetInput {
  chunkSizeBytes?: number;
}

export interface ReplaceAssetInput extends UploadAssetInput {
  invalidate?: boolean;
}

export interface GetAssetInput extends CloudinaryAssetRef {}

export interface SearchAssetsInput {
  expression: string;
  maxResults?: number;
  nextCursor?: string;
}

export interface SearchAssetsResult {
  assets: CloudinaryAssetDTO[];
  nextCursor: string | null;
  totalCount: number;
}

export interface UpdateAssetInput extends CloudinaryAssetRef {
  tags?: string[];
  context?: Record<string, string>;
  moderationStatus?: string;
}

export interface RenameAssetInput extends CloudinaryAssetRef {
  toPublicId: string;
  invalidate?: boolean;
}

export interface DeleteAssetInput extends CloudinaryAssetRef {
  invalidate?: boolean;
}

export interface RestoreAssetsInput {
  assetIds: string[];
}

export interface GenerateDerivativesInput extends CloudinaryAssetRef {
  transformations: string[];
  notificationUrl: string;
}

export interface GenerateDerivativesResult {
  publicId: string;
  accepted: true;
  transformations: TransformationDTO[];
}

export interface AddTagsInput {
  publicIds: string[];
  tags: string[];
}

export interface RemoveTagsInput {
  publicIds: string[];
  tags: string[];
}

export interface AssetResult {
  asset: CloudinaryAssetDTO;
}

export interface DeleteAssetResult {
  publicId: string;
  deleted: true;
}

export interface RestoreAssetsResult {
  assets: CloudinaryAssetDTO[];
}

export interface TagAssetsResult {
  publicIds: string[];
  tags: string[];
}

export interface RenameAssetResult {
  asset: CloudinaryAssetDTO;
}
