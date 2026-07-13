import { describe, expect, it, vi } from "vitest";
import {
  pineconeSdkPort,
  type PineconeCreateClient,
  type PineconeSdk,
  type PineconeSdkDataIndex,
  type PineconeSdkImportModel,
  type PineconeSdkIndexModel,
} from "../src/client.js";

// A fake Pinecone SDK. Each method resolves a fixed value or delegates to an
// injected function so a test can throw a vendor error. The port must never
// reach for an internal waiter, so none exist on the fake.

const resolve = <T>(value: T | (() => unknown) | undefined, fallback: T) =>
  typeof value === "function" ? (value as () => unknown) : async () => value ?? fallback;

function readyModel(overrides: Partial<PineconeSdkIndexModel> = {}): PineconeSdkIndexModel {
  return {
    name: "docs",
    dimension: 1536,
    metric: "cosine",
    host: "docs-abc123.svc.pinecone.io",
    spec: { serverless: { cloud: "aws", region: "us-east-1" } },
    status: { ready: true, state: "Ready" },
    ...overrides,
  };
}

interface Overrides {
  describeIndex?: unknown;
  createIndex?: unknown;
  deleteIndex?: unknown;
  upsert?: unknown;
  fetch?: unknown;
  query?: unknown;
  deleteMany?: unknown;
  deleteAll?: unknown;
  createNamespace?: unknown;
  listNamespaces?: unknown;
  describeNamespace?: unknown;
  deleteNamespace?: unknown;
  startImport?: unknown;
  describeImport?: unknown;
  cancelImport?: unknown;
}

function makeSdk(o: Overrides = {}) {
  const dataIndex: Record<keyof PineconeSdkDataIndex, ReturnType<typeof vi.fn>> = {
    upsert: vi.fn(resolve(o.upsert, undefined)),
    fetch: vi.fn(resolve(o.fetch, { records: {}, namespace: "" })),
    query: vi.fn(resolve(o.query, { matches: [], namespace: "" })),
    deleteMany: vi.fn(resolve(o.deleteMany, undefined)),
    deleteAll: vi.fn(resolve(o.deleteAll, undefined)),
    createNamespace: vi.fn(resolve(o.createNamespace, { name: "ns", recordCount: 0 })),
    listNamespaces: vi.fn(resolve(o.listNamespaces, { namespaces: [], totalCount: 0 })),
    describeNamespace: vi.fn(resolve(o.describeNamespace, { name: "ns" })),
    deleteNamespace: vi.fn(resolve(o.deleteNamespace, undefined)),
    startImport: vi.fn(resolve(o.startImport, { id: "imp_1" })),
    describeImport: vi.fn(resolve(o.describeImport, { id: "imp_1", status: "Completed" })),
    cancelImport: vi.fn(resolve(o.cancelImport, {})),
  };
  const index = vi.fn(() => dataIndex as unknown as PineconeSdkDataIndex);
  const sdk = {
    describeIndex: vi.fn(resolve(o.describeIndex, readyModel())),
    createIndex: vi.fn(resolve(o.createIndex, undefined)),
    deleteIndex: vi.fn(resolve(o.deleteIndex, undefined)),
    index,
  };
  return { sdk, dataIndex, index };
}

function factory(sdk: unknown, spy?: PineconeCreateClient): PineconeCreateClient {
  return (config) => {
    spy?.(config);
    return sdk as unknown as PineconeSdk;
  };
}

class FakePineconeError extends Error {
  constructor(
    message: string,
    name: string,
    public status?: number,
  ) {
    super(message);
    this.name = name;
  }
}
const notFound = () => new FakePineconeError("not found", "PineconeNotFoundError", 404);
const conflict = () => new FakePineconeError("conflict", "PineconeConflictError", 409);

describe("pineconeSdkPort lazy authentication", () => {
  it("constructs Pinecone lazily with retries disabled", async () => {
    const { sdk } = makeSdk();
    const createClient = vi.fn(factory(sdk));
    const port = pineconeSdkPort({ env: { PINECONE_API_KEY: "pc_test" }, createClient });
    expect(createClient).not.toHaveBeenCalled();
    await port.describeIndex("docs");
    expect(createClient).toHaveBeenCalledWith({ apiKey: "pc_test", maxRetries: 0 });
  });

  it("does not read PINECONE_API_KEY at construction", () => {
    const { sdk } = makeSdk();
    const create = vi.fn();
    expect(() =>
      pineconeSdkPort({ env: {}, createClient: factory(sdk, create) }),
    ).not.toThrow();
    expect(create).not.toHaveBeenCalled();
  });

  it("throws only on the first port call when the key is missing", async () => {
    const { sdk } = makeSdk();
    const port = pineconeSdkPort({ env: {}, createClient: factory(sdk) });
    await expect(port.describeIndex("docs")).rejects.toThrow(/PINECONE_API_KEY/);
  });

  it("constructs the SDK once across calls", async () => {
    const { sdk } = makeSdk();
    const create = vi.fn();
    const port = pineconeSdkPort({
      env: { PINECONE_API_KEY: "pc_test" },
      createClient: factory(sdk, create),
    });
    await port.describeIndex("docs");
    await port.describeIndex("docs");
    expect(create).toHaveBeenCalledTimes(1);
  });
});

const env = { PINECONE_API_KEY: "pc_test" };

describe("index mapping and find-or-create", () => {
  it("maps a raw index model into an IndexDTO", async () => {
    const { sdk } = makeSdk({
      describeIndex: readyModel({ deletionProtection: "enabled", tags: { team: "search" } }),
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    expect(await port.describeIndex("docs")).toEqual({
      name: "docs",
      host: "docs-abc123.svc.pinecone.io",
      dimension: 1536,
      metric: "cosine",
      cloud: "aws",
      region: "us-east-1",
      status: "Ready",
      ready: true,
    });
  });

  it("ensureIndex returns an existing compatible index without creating", async () => {
    const { sdk } = makeSdk();
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const dto = await port.ensureIndex({
      name: "docs",
      dimension: 1536,
      metric: "cosine",
      cloud: "aws",
      region: "us-east-1",
    });
    expect(dto.name).toBe("docs");
    expect(sdk.createIndex).not.toHaveBeenCalled();
  });

  it("ensureIndex creates only when the index is absent", async () => {
    const describeIndex = vi
      .fn()
      .mockRejectedValueOnce(notFound())
      .mockResolvedValue(readyModel());
    const { sdk } = makeSdk();
    sdk.describeIndex = describeIndex;
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const dto = await port.ensureIndex({
      name: "docs",
      dimension: 1536,
      metric: "cosine",
      cloud: "aws",
      region: "us-east-1",
    });
    expect(dto.ready).toBe(true);
    expect(sdk.createIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "docs",
        dimension: 1536,
        metric: "cosine",
        spec: { serverless: { cloud: "aws", region: "us-east-1" } },
      }),
    );
  });

  it("ensureIndex rejects an incompatible immutable mismatch", async () => {
    const { sdk } = makeSdk({ describeIndex: readyModel({ dimension: 768 }) });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    await expect(
      port.ensureIndex({
        name: "docs",
        dimension: 1536,
        metric: "cosine",
        cloud: "aws",
        region: "us-east-1",
      }),
    ).rejects.toThrow(/incompatible immutable settings.*dimension 768 != 1536/s);
    expect(sdk.createIndex).not.toHaveBeenCalled();
  });

  it("normalizes a 404 on deleteIndex to success", async () => {
    const { sdk } = makeSdk({
      deleteIndex: () => {
        throw notFound();
      },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    await expect(port.deleteIndex("docs")).resolves.toBeUndefined();
  });
});

describe("data-plane host resolution", () => {
  it("resolves the host via describeIndex before data operations", async () => {
    const { sdk, index } = makeSdk();
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    await port.upsertVectors({
      indexName: "docs",
      vectors: [{ id: "a", values: [0.1, 0.2] }],
    });
    expect(sdk.describeIndex).toHaveBeenCalledWith("docs");
    expect(index).toHaveBeenCalledWith({ host: "docs-abc123.svc.pinecone.io" });
  });

  it("upsertVectors returns the vector count", async () => {
    const { sdk } = makeSdk();
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const count = await port.upsertVectors({
      indexName: "docs",
      namespace: "ns",
      vectors: [
        { id: "a", values: [0.1] },
        { id: "b", values: [0.2] },
      ],
    });
    expect(count).toBe(2);
  });
});

describe("namespace mapping", () => {
  it("maps namespace pagination and total count", async () => {
    const { sdk } = makeSdk({
      listNamespaces: {
        namespaces: [{ name: "ns1", recordCount: 3, schema: { fields: {} } }],
        pagination: { next: "tok_2" },
        totalCount: 5,
      },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const result = await port.listNamespaces({ indexName: "docs" });
    expect(result).toEqual({
      namespaces: [{ name: "ns1", recordCount: 3, schema: { fields: {} } }],
      nextPaginationToken: "tok_2",
      totalCount: 5,
    });
  });

  it("maps an empty final page with a null token", async () => {
    const { sdk } = makeSdk({ listNamespaces: { namespaces: [] } });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const result = await port.listNamespaces({ indexName: "docs" });
    expect(result.nextPaginationToken).toBeNull();
    expect(result.totalCount).toBeNull();
  });

  it("createNamespace recovers from a same-name conflict by describing it", async () => {
    const { sdk, dataIndex } = makeSdk({
      createNamespace: () => {
        throw conflict();
      },
      describeNamespace: { name: "ns1", recordCount: 7 },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const dto = await port.createNamespace({ indexName: "docs", name: "ns1" });
    expect(dto).toEqual({ name: "ns1", recordCount: 7, schema: null });
    expect(dataIndex.describeNamespace).toHaveBeenCalledWith("ns1");
  });

  it("normalizes a 404 on deleteNamespace to success", async () => {
    const { sdk } = makeSdk({
      deleteNamespace: () => {
        throw notFound();
      },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    await expect(port.deleteNamespace("docs", "ns1")).resolves.toBeUndefined();
  });
});

describe("vector mapping and bounds", () => {
  it("fetchVectors keys mapped records by id", async () => {
    const { sdk } = makeSdk({
      fetch: {
        namespace: "ns",
        records: {
          a: { id: "a", values: [0.1, 0.2], metadata: { title: "A" } },
        },
      },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const result = await port.fetchVectors({ indexName: "docs", namespace: "ns", ids: ["a"] });
    expect(result.namespace).toBe("ns");
    expect(result.vectors.a).toEqual({ id: "a", values: [0.1, 0.2], metadata: { title: "A" } });
  });

  it("search maps score, values, and metadata", async () => {
    const { sdk, dataIndex } = makeSdk({
      query: {
        namespace: "ns",
        matches: [{ id: "a", score: 0.87, values: [0.1], metadata: { title: "A" } }],
      },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const result = await port.search({
      indexName: "docs",
      namespace: "ns",
      vector: [0.1, 0.2],
      topK: 5,
      includeMetadata: true,
    });
    expect(result.matches[0]).toEqual({
      id: "a",
      score: 0.87,
      values: [0.1],
      metadata: { title: "A" },
    });
    expect(dataIndex.query).toHaveBeenCalledWith(
      expect.objectContaining({ topK: 5, vector: [0.1, 0.2], namespace: "ns" }),
    );
  });

  it("rejects a search result at or above the 4 MB limit", async () => {
    const big = "x".repeat(5 * 1024 * 1024);
    const { sdk } = makeSdk({
      query: { namespace: "ns", matches: [{ id: "a", score: 1, metadata: { blob: big } }] },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    await expect(
      port.search({ indexName: "docs", vector: [0.1], topK: 1, includeMetadata: true }),
    ).rejects.toThrow(/4 MB task-result limit/);
  });

  it("deleteVectors dispatches deleteAll and normalizes a missing namespace", async () => {
    const { sdk, dataIndex } = makeSdk({
      deleteAll: () => {
        throw notFound();
      },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    await expect(
      port.deleteVectors({ indexName: "docs", namespace: "ns", deleteAll: true }),
    ).resolves.toBeUndefined();
    expect(dataIndex.deleteAll).toHaveBeenCalledWith({ namespace: "ns" });
    expect(dataIndex.deleteMany).not.toHaveBeenCalled();
  });
});

describe("import lifecycle mapping", () => {
  it("startImport returns identity with a pending status", async () => {
    const { sdk } = makeSdk({ startImport: { id: "imp_42" } });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const dto = await port.startImport({ indexName: "docs", uri: "s3://bucket/dir" });
    expect(dto).toEqual({
      id: "imp_42",
      uri: "s3://bucket/dir",
      status: "Pending",
      createdAt: null,
      finishedAt: null,
      percentComplete: null,
      error: null,
    });
  });

  it("getImport maps an import model, coercing Date fields to ISO strings", async () => {
    const created = new Date("2026-07-13T10:00:00.000Z");
    const model: PineconeSdkImportModel = {
      id: "imp_42",
      uri: "s3://bucket/dir",
      status: "InProgress",
      createdAt: created,
      percentComplete: 42,
    };
    const { sdk } = makeSdk({ describeImport: model });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const dto = await port.getImport("docs", "imp_42");
    expect(dto).toEqual({
      id: "imp_42",
      uri: "s3://bucket/dir",
      status: "InProgress",
      createdAt: "2026-07-13T10:00:00.000Z",
      finishedAt: null,
      percentComplete: 42,
      error: null,
    });
  });

  it("maps an unknown import status to Unknown", async () => {
    const { sdk } = makeSdk({ describeImport: { id: "imp_1", status: "Weird" } });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    const dto = await port.getImport("docs", "imp_1");
    expect(dto.status).toBe("Unknown");
  });

  it("cancelImport normalizes an already-terminal import to success", async () => {
    const { sdk } = makeSdk({
      cancelImport: () => {
        throw conflict();
      },
    });
    const port = pineconeSdkPort({ env, createClient: factory(sdk) });
    await expect(port.cancelImport("docs", "imp_1")).resolves.toBeUndefined();
  });
});
