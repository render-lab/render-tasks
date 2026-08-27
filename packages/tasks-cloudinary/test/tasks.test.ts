import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { MediaSource } from "@render-lab/media-contract";
import { uploadAssetImpl } from "../src/uploadAsset.js";
import { uploadLargeAssetImpl } from "../src/uploadLargeAsset.js";
import { replaceAssetImpl } from "../src/replaceAsset.js";
import { getAssetImpl } from "../src/getAsset.js";
import { searchAssetsImpl } from "../src/searchAssets.js";
import { updateAssetImpl } from "../src/updateAsset.js";
import { renameAssetImpl } from "../src/renameAsset.js";
import { deleteAssetImpl } from "../src/deleteAsset.js";
import { restoreAssetsImpl } from "../src/restoreAssets.js";
import { generateDerivativesImpl } from "../src/generateDerivatives.js";
import { addTagsImpl } from "../src/addTags.js";
import { removeTagsImpl } from "../src/removeTags.js";
import type { CloudinaryDeps, CloudinaryPort } from "../src/client.js";
import type { CloudinaryAssetDTO } from "../src/types.js";

const urlSource: MediaSource = {
  kind: "url",
  url: "https://replicate.delivery/out.png",
};

const asset = (overrides: Partial<CloudinaryAssetDTO> = {}): CloudinaryAssetDTO => ({
  assetId: "asset_1",
  publicId: "wave-4/example",
  version: 1,
  resourceType: "image",
  deliveryType: "upload",
  format: "png",
  contentType: "image/png",
  byteCount: 1234,
  width: 800,
  height: 600,
  secureUrl: "https://res.cloudinary.com/demo/image/upload/wave-4/example.png",
  tags: [],
  context: {},
  createdAt: "2026-07-13T00:00:00Z",
  ...overrides,
});

/** Full CloudinaryPort with vi.fn stubs; override only what a test needs. */
function stubPort(overrides: Partial<CloudinaryPort> = {}): CloudinaryPort {
  return {
    ensureUpload: vi.fn(async () => asset()),
    ensureLargeUpload: vi.fn(async () => asset()),
    replaceAsset: vi.fn(async () => asset()),
    getAsset: vi.fn(async () => asset()),
    searchAssets: vi.fn(async () => ({ assets: [], nextCursor: null, totalCount: 0 })),
    updateAsset: vi.fn(async () => asset()),
    renameAsset: vi.fn(async () => asset()),
    deleteAsset: vi.fn(async () => {}),
    restoreAssets: vi.fn(async () => [asset()]),
    generateDerivatives: vi.fn(async () => ({
      publicId: "wave-4/example",
      accepted: true as const,
      transformations: [],
    })),
    addTags: vi.fn(async () => {}),
    removeTags: vi.fn(async () => {}),
    ...overrides,
  };
}

function deps(overrides: Partial<CloudinaryPort> = {}): CloudinaryDeps {
  return { cloudinary: stubPort(overrides) };
}

describe("cloudinary.uploadAsset", () => {
  it("delegates to ensureUpload and wraps the plain DTO", async () => {
    const ensureUpload = vi.fn(async () => asset({ publicId: "wave-4/img" }));
    const input = { publicId: "wave-4/img", source: urlSource, resourceType: "image" as const };
    await expect(uploadAssetImpl(fakeCtx(), input, deps({ ensureUpload }))).resolves.toEqual({
      asset: asset({ publicId: "wave-4/img" }),
    });
    expect(ensureUpload).toHaveBeenCalledWith(input);
  });

  it("rejects an empty publicId before any port call", async () => {
    const ensureUpload = vi.fn(async () => asset());
    await expect(
      uploadAssetImpl(fakeCtx(), { publicId: "", source: urlSource }, deps({ ensureUpload })),
    ).rejects.toThrow(/publicId/);
    expect(ensureUpload).not.toHaveBeenCalled();
  });
});

describe("cloudinary.uploadLargeAsset", () => {
  it("delegates to ensureLargeUpload with the chunk size", async () => {
    const ensureLargeUpload = vi.fn(async () => asset());
    const input = {
      publicId: "wave-4/big",
      source: urlSource,
      chunkSizeBytes: 6_000_000,
    };
    await expect(
      uploadLargeAssetImpl(fakeCtx(), input, deps({ ensureLargeUpload })),
    ).resolves.toEqual({ asset: asset() });
    expect(ensureLargeUpload).toHaveBeenCalledWith(input);
  });

  it("rejects an empty publicId", async () => {
    await expect(
      uploadLargeAssetImpl(fakeCtx(), { publicId: "", source: urlSource }, deps()),
    ).rejects.toThrow(/publicId/);
  });
});

describe("cloudinary.replaceAsset", () => {
  it("delegates to replaceAsset and never uses ensure behavior", async () => {
    const replaceAsset = vi.fn(async () => asset({ version: 2 }));
    const ensureUpload = vi.fn(async () => asset());
    const input = { publicId: "wave-4/img", source: urlSource, invalidate: true };
    await expect(
      replaceAssetImpl(fakeCtx(), input, deps({ replaceAsset, ensureUpload })),
    ).resolves.toEqual({ asset: asset({ version: 2 }) });
    expect(replaceAsset).toHaveBeenCalledWith(input);
    expect(ensureUpload).not.toHaveBeenCalled();
  });

  it("rejects an empty publicId", async () => {
    await expect(
      replaceAssetImpl(fakeCtx(), { publicId: "", source: urlSource }, deps()),
    ).rejects.toThrow(/publicId/);
  });
});

describe("cloudinary.getAsset", () => {
  it("delegates to getAsset", async () => {
    const getAsset = vi.fn(async () => asset());
    const input = { publicId: "wave-4/img", resourceType: "image" as const };
    await expect(getAssetImpl(fakeCtx(), input, deps({ getAsset }))).resolves.toEqual({
      asset: asset(),
    });
    expect(getAsset).toHaveBeenCalledWith(input);
  });
});

describe("cloudinary.searchAssets", () => {
  it("returns the paginated search result unchanged", async () => {
    const result = {
      assets: [asset()],
      nextCursor: "cursor_2",
      totalCount: 42,
    };
    const searchAssets = vi.fn(async () => result);
    const input = { expression: "tags=wave-4", maxResults: 10, nextCursor: "cursor_1" };
    await expect(searchAssetsImpl(fakeCtx(), input, deps({ searchAssets }))).resolves.toEqual(result);
    expect(searchAssets).toHaveBeenCalledWith(input);
  });
});

describe("cloudinary.updateAsset", () => {
  it("delegates an absolute update", async () => {
    const updateAsset = vi.fn(async () => asset({ tags: ["a"] }));
    const input = { publicId: "wave-4/img", tags: ["a"], moderationStatus: "approved" };
    await expect(updateAssetImpl(fakeCtx(), input, deps({ updateAsset }))).resolves.toEqual({
      asset: asset({ tags: ["a"] }),
    });
    expect(updateAsset).toHaveBeenCalledWith(input);
  });
});

describe("cloudinary.renameAsset", () => {
  it("delegates a convergent rename", async () => {
    const renameAsset = vi.fn(async () => asset({ publicId: "wave-4/renamed" }));
    const input = { publicId: "wave-4/img", toPublicId: "wave-4/renamed" };
    await expect(renameAssetImpl(fakeCtx(), input, deps({ renameAsset }))).resolves.toEqual({
      asset: asset({ publicId: "wave-4/renamed" }),
    });
    expect(renameAsset).toHaveBeenCalledWith(input);
  });
});

describe("cloudinary.deleteAsset", () => {
  it("normalizes to a deleted result", async () => {
    const deleteAsset = vi.fn(async () => {});
    const input = { publicId: "wave-4/img" };
    await expect(deleteAssetImpl(fakeCtx(), input, deps({ deleteAsset }))).resolves.toEqual({
      publicId: "wave-4/img",
      deleted: true,
    });
    expect(deleteAsset).toHaveBeenCalledWith(input);
  });

  it("treats a repeated delete as success", async () => {
    const deleteAsset = vi.fn(async () => {});
    await expect(
      deleteAssetImpl(fakeCtx(), { publicId: "wave-4/img" }, deps({ deleteAsset })),
    ).resolves.toEqual({ publicId: "wave-4/img", deleted: true });
    await expect(
      deleteAssetImpl(fakeCtx(), { publicId: "wave-4/img" }, deps({ deleteAsset })),
    ).resolves.toEqual({ publicId: "wave-4/img", deleted: true });
  });
});

describe("cloudinary.restoreAssets", () => {
  it("delegates to restoreAssets and wraps the list", async () => {
    const restoreAssets = vi.fn(async () => [asset(), asset({ publicId: "b" })]);
    await expect(
      restoreAssetsImpl(fakeCtx(), { assetIds: ["a", "b"] }, deps({ restoreAssets })),
    ).resolves.toEqual({ assets: [asset(), asset({ publicId: "b" })] });
    expect(restoreAssets).toHaveBeenCalledWith(["a", "b"]);
  });

  it("rejects an empty assetIds list", async () => {
    const restoreAssets = vi.fn(async () => []);
    await expect(
      restoreAssetsImpl(fakeCtx(), { assetIds: [] }, deps({ restoreAssets })),
    ).rejects.toThrow(/assetIds/);
    expect(restoreAssets).not.toHaveBeenCalled();
  });
});

describe("cloudinary.generateDerivatives", () => {
  it("submits async eager generation and returns accepted", async () => {
    const generateDerivatives = vi.fn(async () => ({
      publicId: "wave-4/img",
      accepted: true as const,
      transformations: [{ transformation: "w_100", secureUrl: null }],
    }));
    const input = {
      publicId: "wave-4/img",
      transformations: ["w_100"],
      notificationUrl: "https://example.com/hook",
    };
    await expect(
      generateDerivativesImpl(fakeCtx(), input, deps({ generateDerivatives })),
    ).resolves.toEqual({
      publicId: "wave-4/img",
      accepted: true,
      transformations: [{ transformation: "w_100", secureUrl: null }],
    });
    expect(generateDerivatives).toHaveBeenCalledWith(input);
  });

  it("rejects empty transformations", async () => {
    const generateDerivatives = vi.fn(async () => ({
      publicId: "x",
      accepted: true as const,
      transformations: [],
    }));
    await expect(
      generateDerivativesImpl(
        fakeCtx(),
        { publicId: "x", transformations: [], notificationUrl: "https://e.com/h" },
        deps({ generateDerivatives }),
      ),
    ).rejects.toThrow(/transformations/);
    expect(generateDerivatives).not.toHaveBeenCalled();
  });

  it("rejects a missing notificationUrl", async () => {
    await expect(
      generateDerivativesImpl(
        fakeCtx(),
        { publicId: "x", transformations: ["w_100"], notificationUrl: "" },
        deps(),
      ),
    ).rejects.toThrow(/notificationUrl/);
  });
});

describe("cloudinary.addTags", () => {
  it("delegates set-like tag additions", async () => {
    const addTags = vi.fn(async () => {});
    await expect(
      addTagsImpl(fakeCtx(), { publicIds: ["a", "b"], tags: ["x"] }, deps({ addTags })),
    ).resolves.toEqual({ publicIds: ["a", "b"], tags: ["x"] });
    expect(addTags).toHaveBeenCalledWith(["a", "b"], ["x"]);
  });

  it("rejects empty publicIds or tags", async () => {
    await expect(
      addTagsImpl(fakeCtx(), { publicIds: [], tags: ["x"] }, deps()),
    ).rejects.toThrow(/publicIds/);
    await expect(
      addTagsImpl(fakeCtx(), { publicIds: ["a"], tags: [] }, deps()),
    ).rejects.toThrow(/tags/);
  });
});

describe("cloudinary.removeTags", () => {
  it("delegates set-like tag removals", async () => {
    const removeTags = vi.fn(async () => {});
    await expect(
      removeTagsImpl(fakeCtx(), { publicIds: ["a"], tags: ["x", "y"] }, deps({ removeTags })),
    ).resolves.toEqual({ publicIds: ["a"], tags: ["x", "y"] });
    expect(removeTags).toHaveBeenCalledWith(["a"], ["x", "y"]);
  });

  it("rejects empty publicIds or tags", async () => {
    await expect(
      removeTagsImpl(fakeCtx(), { publicIds: [], tags: ["x"] }, deps()),
    ).rejects.toThrow(/publicIds/);
    await expect(
      removeTagsImpl(fakeCtx(), { publicIds: ["a"], tags: [] }, deps()),
    ).rejects.toThrow(/tags/);
  });
});
