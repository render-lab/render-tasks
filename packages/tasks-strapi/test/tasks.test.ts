import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { findImpl } from "../src/find.js";
import { findOneImpl } from "../src/findOne.js";
import { createImpl } from "../src/create.js";
import { updateImpl } from "../src/update.js";
import { deleteDocumentImpl } from "../src/deleteDocument.js";
import { uploadImpl } from "../src/upload.js";
import { findMediaImpl } from "../src/findMedia.js";
import { deleteMediaImpl } from "../src/deleteMedia.js";
import { encodeQuery, type StrapiPort } from "../src/client.js";
import type { MediaFile, StrapiDocument } from "../src/types.js";

const doc: StrapiDocument = { documentId: "abc123", id: 1, title: "Hello" };
const file: MediaFile = {
  id: 7,
  name: "logo.png",
  url: "/uploads/logo.png",
  mime: "image/png",
  size: 12,
  alternativeText: null,
  caption: null,
};

function port(overrides: Partial<StrapiPort> = {}): StrapiPort {
  return {
    find: vi.fn(async () => ({ data: [doc], meta: { pagination: { total: 1 } } })),
    findOne: vi.fn(async () => ({ data: doc, meta: {} })),
    create: vi.fn(async () => ({ data: doc, meta: {} })),
    update: vi.fn(async () => ({ data: doc, meta: {} })),
    delete: vi.fn(async () => {}),
    upload: vi.fn(async () => [file]),
    findMedia: vi.fn(async () => [file]),
    deleteMedia: vi.fn(async () => file),
    ...overrides,
  };
}

describe("encodeQuery", () => {
  it("returns an empty string for undefined", () => {
    expect(encodeQuery(undefined)).toBe("");
  });
  it("serializes filters, sort and pagination qs-style", () => {
    const qs = encodeQuery({
      filters: { title: { $eq: "Hello" } },
      sort: ["name:asc"],
      pagination: { pageSize: 10 },
      status: "published",
    });
    expect(qs).toContain("filters%5Btitle%5D%5B%24eq%5D=Hello");
    expect(qs).toContain("sort%5B0%5D=name%3Aasc");
    expect(qs).toContain("pagination%5BpageSize%5D=10");
    expect(qs).toContain("status=published");
    expect(qs.startsWith("?")).toBe(true);
  });
});

describe("findImpl", () => {
  it("delegates to the port with the query", async () => {
    const find = vi.fn(async () => ({ data: [doc], meta: {} }));
    const res = await findImpl(
      fakeCtx(),
      { pluralApiId: "articles", query: { status: "published" } },
      { strapi: port({ find }) },
    );
    expect(find).toHaveBeenCalledWith({ pluralApiId: "articles", query: { status: "published" } });
    expect(res.data).toEqual([doc]);
  });
  it("rejects an empty pluralApiId", async () => {
    await expect(findImpl(fakeCtx(), { pluralApiId: "  " }, { strapi: port() })).rejects.toThrow(
      /nonempty pluralApiId/,
    );
  });
});

describe("findOneImpl", () => {
  it("fetches by documentId", async () => {
    const findOne = vi.fn(async () => ({ data: doc, meta: {} }));
    const res = await findOneImpl(
      fakeCtx(),
      { pluralApiId: "articles", documentId: "abc123" },
      { strapi: port({ findOne }) },
    );
    expect(findOne).toHaveBeenCalledWith({ pluralApiId: "articles", documentId: "abc123" });
    expect(res.data).toEqual(doc);
  });
  it("rejects an empty documentId", async () => {
    await expect(
      findOneImpl(fakeCtx(), { pluralApiId: "articles", documentId: "" }, { strapi: port() }),
    ).rejects.toThrow(/nonempty documentId/);
  });
});

describe("createImpl", () => {
  it("creates with the data payload", async () => {
    const create = vi.fn(async () => ({ data: doc, meta: {} }));
    const res = await createImpl(
      fakeCtx(),
      { pluralApiId: "articles", data: { title: "Hi" } },
      { strapi: port({ create }) },
    );
    expect(create).toHaveBeenCalledWith({ pluralApiId: "articles", data: { title: "Hi" } });
    expect(res.data).toEqual(doc);
  });
});

describe("updateImpl", () => {
  it("updates by documentId", async () => {
    const update = vi.fn(async () => ({ data: doc, meta: {} }));
    await updateImpl(
      fakeCtx(),
      { pluralApiId: "articles", documentId: "abc123", data: { title: "New" } },
      { strapi: port({ update }) },
    );
    expect(update).toHaveBeenCalledWith({
      pluralApiId: "articles",
      documentId: "abc123",
      data: { title: "New" },
    });
  });
  it("rejects an empty documentId", async () => {
    await expect(
      updateImpl(
        fakeCtx(),
        { pluralApiId: "articles", documentId: "", data: {} },
        { strapi: port() },
      ),
    ).rejects.toThrow(/nonempty documentId/);
  });
});

describe("deleteDocumentImpl", () => {
  it("deletes and echoes the documentId", async () => {
    const del = vi.fn(async () => {});
    const res = await deleteDocumentImpl(
      fakeCtx(),
      { pluralApiId: "articles", documentId: "abc123" },
      { strapi: port({ delete: del }) },
    );
    expect(del).toHaveBeenCalledWith({ pluralApiId: "articles", documentId: "abc123" });
    expect(res).toEqual({ documentId: "abc123", deleted: true });
  });
});

describe("uploadImpl", () => {
  it("decodes base64, bounds it, and uploads", async () => {
    const upload = vi.fn(async () => [file]);
    const res = await uploadImpl(
      fakeCtx(),
      { base64: Buffer.from("x").toString("base64"), contentType: "image/png", filename: "logo.png" },
      { strapi: port({ upload }) },
    );
    expect(upload).toHaveBeenCalled();
    expect(res).toEqual([file]);
  });
  it("rejects a missing filename", async () => {
    await expect(
      uploadImpl(
        fakeCtx(),
        { base64: "AA==", contentType: "image/png", filename: "" },
        { strapi: port() },
      ),
    ).rejects.toThrow(/filename/);
  });
});

describe("findMediaImpl", () => {
  it("lists media files", async () => {
    const res = await findMediaImpl(fakeCtx(), {}, { strapi: port() });
    expect(res).toEqual([file]);
  });
});

describe("deleteMediaImpl", () => {
  it("deletes a media file by id", async () => {
    const deleteMedia = vi.fn(async () => file);
    const res = await deleteMediaImpl(fakeCtx(), { id: 7 }, { strapi: port({ deleteMedia }) });
    expect(deleteMedia).toHaveBeenCalledWith(7);
    expect(res).toEqual(file);
  });
});
