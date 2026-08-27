import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getEntriesImpl } from "../src/getEntries.js";
import { getEntryImpl } from "../src/getEntry.js";
import { createEntryImpl } from "../src/createEntry.js";
import { updateEntryImpl } from "../src/updateEntry.js";
import { publishEntryImpl } from "../src/publishEntry.js";
import { unpublishEntryImpl } from "../src/unpublishEntry.js";
import { deleteEntryImpl } from "../src/deleteEntry.js";
import { getAssetsImpl } from "../src/getAssets.js";
import { createAssetImpl } from "../src/createAsset.js";
import { publishAssetImpl } from "../src/publishAsset.js";
import { getContentTypesImpl } from "../src/getContentTypes.js";
import { encodeQuery, type ContentfulPort } from "../src/client.js";
import type { AssetDTO, ContentTypeDTO, EntryDTO } from "../src/types.js";

const entry: EntryDTO = {
  id: "e1",
  type: "Entry",
  contentType: "post",
  version: 3,
  publishedVersion: 2,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
  fields: { title: { "en-US": "Hello" } },
};
const asset: AssetDTO = {
  id: "a1",
  type: "Asset",
  version: 2,
  publishedVersion: null,
  createdAt: null,
  updatedAt: null,
  fields: { title: { "en-US": "Logo" } },
};
const contentType: ContentTypeDTO = {
  id: "post",
  name: "Post",
  displayField: "title",
  fields: [{ id: "title", name: "Title", type: "Symbol", required: true, localized: true }],
};

function port(overrides: Partial<ContentfulPort> = {}): ContentfulPort {
  return {
    getEntries: vi.fn(async () => ({ items: [entry], total: 1, skip: 0, limit: 100 })),
    getEntry: vi.fn(async () => entry),
    createEntry: vi.fn(async () => entry),
    updateEntry: vi.fn(async () => ({ ...entry, version: 4 })),
    publishEntry: vi.fn(async () => ({ ...entry, publishedVersion: 3 })),
    unpublishEntry: vi.fn(async () => ({ ...entry, publishedVersion: null })),
    deleteEntry: vi.fn(async () => {}),
    getAssets: vi.fn(async () => ({ items: [asset], total: 1, skip: 0, limit: 100 })),
    createAsset: vi.fn(async () => asset),
    publishAsset: vi.fn(async () => ({ ...asset, publishedVersion: 2 })),
    getContentTypes: vi.fn(async () => ({ items: [contentType], total: 1, skip: 0, limit: 100 })),
    ...overrides,
  };
}

describe("encodeQuery", () => {
  it("serializes a flat query and CSVs arrays", () => {
    expect(encodeQuery(undefined)).toBe("");
    const qs = encodeQuery({ content_type: "post", "sys.id[in]": ["a", "b"], limit: 5 });
    expect(qs).toContain("content_type=post");
    expect(qs).toContain("sys.id%5Bin%5D=a%2Cb");
    expect(qs).toContain("limit=5");
  });
});

describe("getEntriesImpl", () => {
  it("queries the delivery API", async () => {
    const getEntries = vi.fn(async () => ({ items: [entry], total: 1, skip: 0, limit: 100 }));
    const res = await getEntriesImpl(
      fakeCtx(),
      { query: { content_type: "post" } },
      { contentful: port({ getEntries }) },
    );
    expect(getEntries).toHaveBeenCalledWith({ content_type: "post" });
    expect(res.items).toEqual([entry]);
  });
});

describe("getEntryImpl", () => {
  it("reads a single entry with its version", async () => {
    const res = await getEntryImpl(fakeCtx(), { id: "e1" }, { contentful: port() });
    expect(res.version).toBe(3);
  });
  it("rejects an empty id", async () => {
    await expect(getEntryImpl(fakeCtx(), { id: "" }, { contentful: port() })).rejects.toThrow(/nonempty id/);
  });
});

describe("createEntryImpl", () => {
  it("creates with the content type and fields", async () => {
    const createEntry = vi.fn(async () => entry);
    await createEntryImpl(
      fakeCtx(),
      { contentType: "post", fields: { title: { "en-US": "Hi" } } },
      { contentful: port({ createEntry }) },
    );
    expect(createEntry).toHaveBeenCalledWith({
      contentType: "post",
      fields: { title: { "en-US": "Hi" } },
    });
  });
  it("requires a content type", async () => {
    await expect(
      createEntryImpl(fakeCtx(), { contentType: "  ", fields: {} }, { contentful: port() }),
    ).rejects.toThrow(/contentType/);
  });
});

describe("updateEntryImpl", () => {
  it("passes the version for optimistic concurrency", async () => {
    const updateEntry = vi.fn(async () => ({ ...entry, version: 4 }));
    const res = await updateEntryImpl(
      fakeCtx(),
      { id: "e1", version: 3, fields: { title: { "en-US": "New" } } },
      { contentful: port({ updateEntry }) },
    );
    expect(updateEntry).toHaveBeenCalledWith({
      id: "e1",
      version: 3,
      fields: { title: { "en-US": "New" } },
    });
    expect(res.version).toBe(4);
  });
});

describe("publishEntryImpl / unpublishEntryImpl", () => {
  it("publishes at a known version", async () => {
    const res = await publishEntryImpl(fakeCtx(), { id: "e1", version: 3 }, { contentful: port() });
    expect(res.publishedVersion).toBe(3);
  });
  it("unpublishes at a known version", async () => {
    const res = await unpublishEntryImpl(fakeCtx(), { id: "e1", version: 3 }, { contentful: port() });
    expect(res.publishedVersion).toBeNull();
  });
});

describe("deleteEntryImpl", () => {
  it("deletes and echoes the id", async () => {
    const deleteEntry = vi.fn(async () => {});
    const res = await deleteEntryImpl(fakeCtx(), { id: "e1" }, { contentful: port({ deleteEntry }) });
    expect(deleteEntry).toHaveBeenCalledWith("e1");
    expect(res).toEqual({ id: "e1", deleted: true });
  });
});

describe("getAssetsImpl", () => {
  it("queries the delivery API for assets", async () => {
    const res = await getAssetsImpl(fakeCtx(), {}, { contentful: port() });
    expect(res.items).toEqual([asset]);
  });
});

describe("createAssetImpl", () => {
  it("creates and processes an asset", async () => {
    const createAsset = vi.fn(async () => asset);
    const res = await createAssetImpl(
      fakeCtx(),
      {
        fields: {
          title: { "en-US": "Logo" },
          file: { "en-US": { contentType: "image/png", fileName: "logo.png", upload: "https://x/logo.png" } },
        },
      },
      { contentful: port({ createAsset }) },
    );
    expect(createAsset).toHaveBeenCalled();
    expect(res).toEqual(asset);
  });
  it("requires a locale-keyed file field", async () => {
    await expect(
      createAssetImpl(fakeCtx(), { fields: { title: { "en-US": "no file" } } }, { contentful: port() }),
    ).rejects.toThrow(/fields\.file/);
  });
});

describe("publishAssetImpl", () => {
  it("publishes an asset at a known version", async () => {
    const res = await publishAssetImpl(fakeCtx(), { id: "a1", version: 2 }, { contentful: port() });
    expect(res.publishedVersion).toBe(2);
  });
});

describe("getContentTypesImpl", () => {
  it("lists the content model", async () => {
    const res = await getContentTypesImpl(fakeCtx(), {}, { contentful: port() });
    expect(res.items[0]!.id).toBe("post");
  });
});
