import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { searchAssetsImpl } from "../src/searchAssets.js";
import { getAssetImpl } from "../src/getAsset.js";
import { uploadAssetImpl } from "../src/uploadAsset.js";
import { deleteAssetImpl } from "../src/deleteAsset.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and real CLOUDINARY_* credentials are
// set. Read-only search runs by default; anything that mutates the account is
// gated a second time behind RUN_LIVE_MUTATING=1.
describe.skipIf(!process.env.RUN_LIVE)("cloudinary live", () => {
  it("searches the asset library through the default port", async () => {
    const result = await searchAssetsImpl(fakeCtx(), {
      expression: "resource_type:image",
      maxResults: 1,
    });
    expect(Array.isArray(result.assets)).toBe(true);
    expect(typeof result.totalCount).toBe("number");
  });

  describe.skipIf(!process.env.RUN_LIVE_MUTATING)("mutating", () => {
    const publicId = `render-tasks-live/${Date.now()}`;

    it("uploads, reads, and deletes a small remote image", async () => {
      const uploaded = await uploadAssetImpl(fakeCtx(), {
        publicId,
        resourceType: "image",
        source: {
          kind: "url",
          url: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
        },
        maxSourceBytes: 5_000_000,
      });
      expect(uploaded.asset.publicId).toBe(publicId);
      expect(uploaded.asset.secureUrl).toContain("cloudinary.com");

      const fetched = await getAssetImpl(fakeCtx(), { publicId, resourceType: "image" });
      expect(fetched.asset.publicId).toBe(publicId);

      const deleted = await deleteAssetImpl(fakeCtx(), { publicId, resourceType: "image" });
      expect(deleted).toEqual({ publicId, deleted: true });
    });
  });
});
