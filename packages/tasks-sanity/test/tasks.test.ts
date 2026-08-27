import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { queryImpl } from "../src/query.js";
import { getDocumentImpl } from "../src/getDocument.js";
import { getDocumentsImpl } from "../src/getDocuments.js";
import { createDocumentImpl } from "../src/createDocument.js";
import { patchDocumentImpl } from "../src/patchDocument.js";
import { deleteDocumentImpl } from "../src/deleteDocument.js";
import { deleteByQueryImpl } from "../src/deleteByQuery.js";
import { mutateImpl } from "../src/mutate.js";
import { uploadAssetImpl } from "../src/uploadAsset.js";
import { deleteAssetImpl } from "../src/deleteAsset.js";
import type { SanityPort } from "../src/client.js";
import type { AssetDTO, SanityDocument } from "../src/types.js";

const doc: SanityDocument = { _id: "post_1", _type: "post", title: "Hello" };
const asset: AssetDTO = {
  _id: "image-abc-200x200-png",
  url: "https://cdn.sanity.io/images/p/d/abc-200x200.png",
  assetType: "image",
  contentType: "image/png",
  size: 1234,
  originalFilename: "logo.png",
};

function port(overrides: Partial<SanityPort> = {}): SanityPort {
  return {
    query: vi.fn(async () => [doc]),
    getDocument: vi.fn(async () => doc),
    getDocuments: vi.fn(async () => [doc, null]),
    create: vi.fn(async () => doc),
    patch: vi.fn(async () => doc),
    delete: vi.fn(async () => ["post_1"]),
    deleteByQuery: vi.fn(async () => ["post_1", "post_2"]),
    mutate: vi.fn(async () => ({
      transactionId: "txn_1",
      results: [{ id: "post_1", operation: "create" }],
    })),
    uploadAsset: vi.fn(async () => asset),
    deleteAsset: vi.fn(async () => ["image-abc-200x200-png"]),
    ...overrides,
  };
}

describe("queryImpl", () => {
  it("runs a GROQ query with params and wraps the result", async () => {
    const query = vi.fn(async () => [doc]);
    const res = await queryImpl(
      fakeCtx(),
      { query: "*[_type == $t]", params: { t: "post" } },
      { sanity: port({ query }) },
    );
    expect(query).toHaveBeenCalledWith("*[_type == $t]", { t: "post" });
    expect(res).toEqual({ result: [doc] });
  });

  it("defaults params to an empty object", async () => {
    const query = vi.fn(async () => []);
    await queryImpl(fakeCtx(), { query: "*[_type == 'post']" }, { sanity: port({ query }) });
    expect(query).toHaveBeenCalledWith("*[_type == 'post']", {});
  });
});

describe("getDocumentImpl", () => {
  it("returns the document", async () => {
    const res = await getDocumentImpl(fakeCtx(), { id: "post_1" }, { sanity: port() });
    expect(res).toEqual(doc);
  });
  it("returns null when absent", async () => {
    const res = await getDocumentImpl(
      fakeCtx(),
      { id: "missing" },
      { sanity: port({ getDocument: vi.fn(async () => null) }) },
    );
    expect(res).toBeNull();
  });
});

describe("getDocumentsImpl", () => {
  it("batch-fetches and preserves order with null gaps", async () => {
    const getDocuments = vi.fn(async () => [doc, null]);
    const res = await getDocumentsImpl(
      fakeCtx(),
      { ids: ["post_1", "missing"] },
      { sanity: port({ getDocuments }) },
    );
    expect(getDocuments).toHaveBeenCalledWith(["post_1", "missing"]);
    expect(res).toEqual({ documents: [doc, null] });
  });
  it("rejects an empty id list", async () => {
    await expect(getDocumentsImpl(fakeCtx(), { ids: [] }, { sanity: port() })).rejects.toThrow(
      /at least one id/,
    );
  });
});

describe("createDocumentImpl", () => {
  it("defaults to createOrReplace", async () => {
    const create = vi.fn(async () => doc);
    await createDocumentImpl(
      fakeCtx(),
      { document: { _type: "post", title: "Hi" } },
      { sanity: port({ create }) },
    );
    expect(create).toHaveBeenCalledWith({ _type: "post", title: "Hi" }, "createOrReplace");
  });

  it("passes an explicit mode through", async () => {
    const create = vi.fn(async () => doc);
    await createDocumentImpl(
      fakeCtx(),
      { document: { _id: "x", _type: "post" }, mode: "createIfNotExists" },
      { sanity: port({ create }) },
    );
    expect(create).toHaveBeenCalledWith({ _id: "x", _type: "post" }, "createIfNotExists");
  });

  it("requires _type", async () => {
    await expect(
      createDocumentImpl(fakeCtx(), { document: { title: "no type" } }, { sanity: port() }),
    ).rejects.toThrow(/_type/);
  });

  it("requires a caller _id for bare create mode", async () => {
    await expect(
      createDocumentImpl(
        fakeCtx(),
        { document: { _type: "post" }, mode: "create" },
        { sanity: port() },
      ),
    ).rejects.toThrow(/_id/);
  });
});

describe("patchDocumentImpl", () => {
  it("delegates the patch input to the port", async () => {
    const patch = vi.fn(async () => doc);
    await patchDocumentImpl(
      fakeCtx(),
      { id: "post_1", set: { title: "New" } },
      { sanity: port({ patch }) },
    );
    expect(patch).toHaveBeenCalledWith({ id: "post_1", set: { title: "New" } });
  });

  it("rejects an empty patch", async () => {
    await expect(patchDocumentImpl(fakeCtx(), { id: "post_1" }, { sanity: port() })).rejects.toThrow(
      /at least one/,
    );
  });
});

describe("deleteDocumentImpl", () => {
  it("returns the deleted ids", async () => {
    const res = await deleteDocumentImpl(fakeCtx(), { id: "post_1" }, { sanity: port() });
    expect(res).toEqual({ deletedIds: ["post_1"] });
  });
});

describe("deleteByQueryImpl", () => {
  it("deletes matching documents", async () => {
    const deleteByQuery = vi.fn(async () => ["post_1", "post_2"]);
    const res = await deleteByQueryImpl(
      fakeCtx(),
      { query: "*[_type == 'draft']" },
      { sanity: port({ deleteByQuery }) },
    );
    expect(deleteByQuery).toHaveBeenCalledWith("*[_type == 'draft']", {});
    expect(res).toEqual({ deletedIds: ["post_1", "post_2"] });
  });
  it("rejects an empty query", async () => {
    await expect(deleteByQueryImpl(fakeCtx(), { query: "  " }, { sanity: port() })).rejects.toThrow(
      /nonempty/,
    );
  });
});

describe("mutateImpl", () => {
  it("submits mutations and returns the transaction result", async () => {
    const mutations = [{ createOrReplace: { _id: "post_1", _type: "post" } }];
    const res = await mutateImpl(fakeCtx(), { mutations }, { sanity: port() });
    expect(res.transactionId).toBe("txn_1");
    expect(res.results).toEqual([{ id: "post_1", operation: "create" }]);
  });
  it("rejects an empty mutation list", async () => {
    await expect(mutateImpl(fakeCtx(), { mutations: [] }, { sanity: port() })).rejects.toThrow(
      /at least one mutation/,
    );
  });
});

describe("uploadAssetImpl", () => {
  it("decodes base64 and uploads to the asset pipeline", async () => {
    const uploadAsset = vi.fn(async () => asset);
    const base64 = Buffer.from("hello").toString("base64");
    const res = await uploadAssetImpl(
      fakeCtx(),
      { assetType: "image", base64, contentType: "image/png", filename: "logo.png" },
      { sanity: port({ uploadAsset }) },
    );
    const [type, data, contentType, filename] = uploadAsset.mock.calls[0]!;
    expect(type).toBe("image");
    expect(Buffer.from(data as Uint8Array).toString()).toBe("hello");
    expect(contentType).toBe("image/png");
    expect(filename).toBe("logo.png");
    expect(res).toEqual(asset);
  });
});

describe("deleteAssetImpl", () => {
  it("returns the deleted asset id", async () => {
    const res = await deleteAssetImpl(
      fakeCtx(),
      { id: "image-abc-200x200-png" },
      { sanity: port() },
    );
    expect(res).toEqual({ deletedIds: ["image-abc-200x200-png"] });
  });
});
