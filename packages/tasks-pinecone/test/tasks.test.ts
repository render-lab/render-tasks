import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { TaskRegistry, type Retry } from "@renderinc/sdk/workflows";
import type { PineconeDeps, PineconePort } from "../src/client.js";
import type { ImportDTO, IndexDTO, SearchResult } from "../src/types.js";

import { provisionIndexImpl } from "../src/provisionIndex.js";
import { deleteIndexImpl } from "../src/deleteIndex.js";
import { createNamespaceImpl } from "../src/createNamespace.js";
import { listNamespacesImpl } from "../src/listNamespaces.js";
import { deleteNamespaceImpl } from "../src/deleteNamespace.js";
import { upsertVectorsImpl } from "../src/upsertVectors.js";
import { fetchVectorsImpl } from "../src/fetchVectors.js";
import { deleteVectorsImpl } from "../src/deleteVectors.js";
import { searchImpl } from "../src/search.js";
import { startImportImpl } from "../src/startImport.js";
import { awaitImportImpl } from "../src/awaitImport.js";
import { cancelImportImpl } from "../src/cancelImport.js";

// Importing the package root registers all 12 pinecone.* tasks as a side effect.
import "../src/index.js";
import {
  PINECONE_RETRY,
  PINECONE_NO_RETRY,
  PINECONE_PROVISION_RETRY,
  PINECONE_IMPORT_RETRY,
} from "../src/retry.js";

// --- Fixtures & fake port -------------------------------------------------

function indexDTO(overrides: Partial<IndexDTO> = {}): IndexDTO {
  return {
    name: "docs",
    host: "docs-abc.svc.pinecone.io",
    dimension: 1536,
    metric: "cosine",
    cloud: "aws",
    region: "us-east-1",
    status: "Ready",
    ready: true,
    ...overrides,
  };
}

function importDTO(overrides: Partial<ImportDTO> = {}): ImportDTO {
  return {
    id: "imp_1",
    uri: "s3://bucket/dir",
    status: "Completed",
    createdAt: null,
    finishedAt: null,
    percentComplete: 100,
    error: null,
    ...overrides,
  };
}

/** Full PineconePort with vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<PineconePort> = {}): PineconePort {
  return {
    ensureIndex: vi.fn(async () => indexDTO()),
    describeIndex: vi.fn(async () => indexDTO()),
    deleteIndex: vi.fn(async () => undefined),
    createNamespace: vi.fn(async () => ({ name: "ns", recordCount: 0, schema: null })),
    listNamespaces: vi.fn(async () => ({
      namespaces: [],
      nextPaginationToken: null,
      totalCount: null,
    })),
    deleteNamespace: vi.fn(async () => undefined),
    upsertVectors: vi.fn(async () => 0),
    fetchVectors: vi.fn(async () => ({ namespace: "", vectors: {} })),
    deleteVectors: vi.fn(async () => undefined),
    search: vi.fn(async () => ({ namespace: "", matches: [] })),
    startImport: vi.fn(async () => importDTO({ status: "Pending", percentComplete: null })),
    getImport: vi.fn(async () => importDTO()),
    cancelImport: vi.fn(async () => undefined),
    ...overrides,
  };
}

const deps = (overrides: Partial<PineconePort> = {}): PineconeDeps => ({
  pinecone: stubPort(overrides),
});

// --- provisionIndex -------------------------------------------------------

describe("provisionIndex", () => {
  it("returns a ready IndexDTO once provisioning finishes", async () => {
    const dto = await provisionIndexImpl(
      fakeCtx(),
      { name: "docs", dimension: 1536, metric: "cosine", cloud: "aws", region: "us-east-1" },
      deps(),
    );
    expect(dto).toEqual(indexDTO());
  });

  it("throws a polling message while the index is still initializing", async () => {
    await expect(
      provisionIndexImpl(
        fakeCtx(),
        { name: "docs", dimension: 1536, metric: "cosine", cloud: "aws", region: "us-east-1" },
        deps({ ensureIndex: vi.fn(async () => indexDTO({ status: "Initializing", ready: false })) }),
      ),
    ).rejects.toThrow(/still provisioning/);
  });

  it("propagates an immutable-mismatch error from the port", async () => {
    await expect(
      provisionIndexImpl(
        fakeCtx(),
        { name: "docs", dimension: 1536, metric: "cosine", cloud: "aws", region: "us-east-1" },
        deps({
          ensureIndex: vi.fn(async () => {
            throw new Error(
              'Pinecone index "docs" exists with incompatible immutable settings: dimension 768 != 1536',
            );
          }),
        }),
      ),
    ).rejects.toThrow(/incompatible immutable settings/);
  });
});

// --- deleteIndex ----------------------------------------------------------

describe("deleteIndex", () => {
  it("returns { name, deleted: true }", async () => {
    expect(await deleteIndexImpl(fakeCtx(), { name: "docs" }, deps())).toEqual({
      name: "docs",
      deleted: true,
    });
  });

  it("treats a missing index (port-normalized) as success", async () => {
    const port = stubPort({ deleteIndex: vi.fn(async () => undefined) });
    expect(await deleteIndexImpl(fakeCtx(), { name: "gone" }, { pinecone: port })).toEqual({
      name: "gone",
      deleted: true,
    });
    expect(port.deleteIndex).toHaveBeenCalledWith("gone");
  });
});

// --- createNamespace ------------------------------------------------------

describe("createNamespace", () => {
  it("returns the mapped namespace", async () => {
    const port = stubPort({
      createNamespace: vi.fn(async () => ({ name: "ns1", recordCount: 7, schema: null })),
    });
    expect(await createNamespaceImpl(fakeCtx(), { indexName: "docs", name: "ns1" }, { pinecone: port })).toEqual(
      { name: "ns1", recordCount: 7, schema: null },
    );
  });

  it("rejects an empty namespace name", async () => {
    await expect(
      createNamespaceImpl(fakeCtx(), { indexName: "docs", name: "  " }, deps()),
    ).rejects.toThrow(/nonempty namespace name/);
  });
});

// --- listNamespaces -------------------------------------------------------

describe("listNamespaces", () => {
  it("preserves the page token and total count", async () => {
    const port = stubPort({
      listNamespaces: vi.fn(async () => ({
        namespaces: [{ name: "ns1", recordCount: 3, schema: null }],
        nextPaginationToken: "tok_2",
        totalCount: 5,
      })),
    });
    expect(await listNamespacesImpl(fakeCtx(), { indexName: "docs" }, { pinecone: port })).toEqual({
      namespaces: [{ name: "ns1", recordCount: 3, schema: null }],
      nextPaginationToken: "tok_2",
      totalCount: 5,
    });
  });

  it("rejects a limit above 1,000", async () => {
    await expect(
      listNamespacesImpl(fakeCtx(), { indexName: "docs", limit: 1_001 }, deps()),
    ).rejects.toThrow(/1,000-item maximum/);
  });
});

// --- deleteNamespace ------------------------------------------------------

describe("deleteNamespace", () => {
  it("returns a normalized delete result", async () => {
    expect(await deleteNamespaceImpl(fakeCtx(), { indexName: "docs", name: "ns1" }, deps())).toEqual({
      indexName: "docs",
      name: "ns1",
      deleted: true,
    });
  });
});

// --- upsertVectors --------------------------------------------------------

describe("upsertVectors", () => {
  it("returns the port's upserted count", async () => {
    const port = stubPort({ upsertVectors: vi.fn(async () => 2) });
    const result = await upsertVectorsImpl(
      fakeCtx(),
      {
        indexName: "docs",
        vectors: [
          { id: "a", values: [0.1, 0.2] },
          { id: "b", values: [0.3, 0.4] },
        ],
      },
      { pinecone: port },
    );
    expect(result).toEqual({ upsertedCount: 2 });
  });

  it("rejects duplicate vector IDs", async () => {
    await expect(
      upsertVectorsImpl(
        fakeCtx(),
        {
          indexName: "docs",
          vectors: [
            { id: "a", values: [0.1] },
            { id: "a", values: [0.2] },
          ],
        },
        deps(),
      ),
    ).rejects.toThrow(/duplicate vector id/);
  });

  it("rejects dimension-inconsistent vectors", async () => {
    await expect(
      upsertVectorsImpl(
        fakeCtx(),
        {
          indexName: "docs",
          vectors: [
            { id: "a", values: [0.1, 0.2] },
            { id: "b", values: [0.3] },
          ],
        },
        deps(),
      ),
    ).rejects.toThrow(/dimension 1, expected 2/);
  });

  it("rejects more than 1,000 vectors", async () => {
    const vectors = Array.from({ length: 1_001 }, (_, i) => ({ id: `v${i}`, values: [0.1] }));
    await expect(
      upsertVectorsImpl(fakeCtx(), { indexName: "docs", vectors }, deps()),
    ).rejects.toThrow(/at most 1,000 vectors/);
  });
});

// --- fetchVectors ---------------------------------------------------------

describe("fetchVectors", () => {
  it("returns a record keyed by ID", async () => {
    const port = stubPort({
      fetchVectors: vi.fn(async () => ({
        namespace: "ns",
        vectors: { a: { id: "a", values: [0.1], metadata: { t: "A" } } },
      })),
    });
    const result = await fetchVectorsImpl(
      fakeCtx(),
      { indexName: "docs", namespace: "ns", ids: ["a"] },
      { pinecone: port },
    );
    expect(result.vectors.a).toEqual({ id: "a", values: [0.1], metadata: { t: "A" } });
  });

  it("rejects more than 1,000 IDs", async () => {
    const ids = Array.from({ length: 1_001 }, (_, i) => `v${i}`);
    await expect(fetchVectorsImpl(fakeCtx(), { indexName: "docs", ids }, deps())).rejects.toThrow(
      /at most 1,000 ids/,
    );
  });
});

// --- deleteVectors --------------------------------------------------------

describe("deleteVectors", () => {
  it("passes a single discriminated mode to the port", async () => {
    const port = stubPort();
    const result = await deleteVectorsImpl(
      fakeCtx(),
      { indexName: "docs", namespace: "ns", ids: ["a", "b"] },
      { pinecone: port },
    );
    expect(result).toEqual({ deleted: true });
    expect(port.deleteVectors).toHaveBeenCalledWith({
      indexName: "docs",
      namespace: "ns",
      ids: ["a", "b"],
    });
  });

  it("rejects zero delete modes", async () => {
    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      deleteVectorsImpl(fakeCtx(), { indexName: "docs" } as any, deps()),
    ).rejects.toThrow(/exactly one of ids, deleteAll, or filter/);
  });

  it("rejects multiple delete modes", async () => {
    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      deleteVectorsImpl(fakeCtx(), { indexName: "docs", ids: ["a"], deleteAll: true } as any, deps()),
    ).rejects.toThrow(/exactly one of ids, deleteAll, or filter/);
  });
});

// --- search ---------------------------------------------------------------

describe("search", () => {
  it("returns the port's mapped matches", async () => {
    const mapped: SearchResult = {
      namespace: "ns",
      matches: [{ id: "a", score: 0.87, values: [0.1], metadata: { t: "A" } }],
    };
    const port = stubPort({ search: vi.fn(async () => mapped) });
    const result = await searchImpl(
      fakeCtx(),
      { indexName: "docs", namespace: "ns", vector: [0.1], topK: 5, includeMetadata: true },
      { pinecone: port },
    );
    expect(result).toEqual(mapped);
  });

  it("rejects both id and vector selectors", async () => {
    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      searchImpl(fakeCtx(), { indexName: "docs", id: "a", vector: [0.1], topK: 5 } as any, deps()),
    ).rejects.toThrow(/exactly one of vector or id/);
  });

  it("rejects neither selector", async () => {
    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      searchImpl(fakeCtx(), { indexName: "docs", topK: 5 } as any, deps()),
    ).rejects.toThrow(/exactly one of vector or id/);
  });

  it("rejects topK above 1,000", async () => {
    await expect(
      searchImpl(fakeCtx(), { indexName: "docs", vector: [0.1], topK: 1_001 }, deps()),
    ).rejects.toThrow(/topK 1001 must be between 1 and 1,000/);
  });
});

// --- startImport ----------------------------------------------------------

describe("startImport", () => {
  it("returns the import identity and pending status", async () => {
    const dto = await startImportImpl(fakeCtx(), { indexName: "docs", uri: "s3://bucket/dir" }, deps());
    expect(dto.id).toBe("imp_1");
    expect(dto.status).toBe("Pending");
  });
});

// --- awaitImport ----------------------------------------------------------

describe("awaitImport", () => {
  it("returns the completed import", async () => {
    const dto = await awaitImportImpl(fakeCtx(), { indexName: "docs", importId: "imp_1" }, deps());
    expect(dto.status).toBe("Completed");
  });

  it("throws an in-progress message while running", async () => {
    await expect(
      awaitImportImpl(
        fakeCtx(),
        { indexName: "docs", importId: "imp_1" },
        deps({ getImport: vi.fn(async () => importDTO({ status: "InProgress", percentComplete: 40 })) }),
      ),
    ).rejects.toThrow(/still in progress/);
  });

  it("throws a distinct terminal error for a failed import", async () => {
    await expect(
      awaitImportImpl(
        fakeCtx(),
        { indexName: "docs", importId: "imp_1" },
        deps({ getImport: vi.fn(async () => importDTO({ status: "Failed", error: "bad file" })) }),
      ),
    ).rejects.toThrow(/terminal status Failed: bad file/);
  });

  it("throws a distinct terminal error for a cancelled import", async () => {
    await expect(
      awaitImportImpl(
        fakeCtx(),
        { indexName: "docs", importId: "imp_1" },
        deps({ getImport: vi.fn(async () => importDTO({ status: "Cancelled" })) }),
      ),
    ).rejects.toThrow(/terminal status Cancelled/);
  });
});

// --- cancelImport ---------------------------------------------------------

describe("cancelImport", () => {
  it("returns a normalized cancellation", async () => {
    expect(
      await cancelImportImpl(fakeCtx(), { indexName: "docs", importId: "imp_1" }, deps()),
    ).toEqual({ indexName: "docs", importId: "imp_1", cancelled: true });
  });
});

// --- registration: exactly 12 names and their retry policies --------------

describe("task registration", () => {
  const byName = new Map(
    TaskRegistry.getInstance()
      .getAllTasks()
      .filter((t) => t.name.startsWith("pinecone."))
      .map((t) => [t.name, t.options?.retry] as const),
  );

  it("registers exactly the 12 pinecone.* tasks", () => {
    expect([...byName.keys()].sort()).toEqual(
      [
        "pinecone.awaitImport",
        "pinecone.cancelImport",
        "pinecone.createNamespace",
        "pinecone.deleteIndex",
        "pinecone.deleteNamespace",
        "pinecone.deleteVectors",
        "pinecone.fetchVectors",
        "pinecone.listNamespaces",
        "pinecone.provisionIndex",
        "pinecone.search",
        "pinecone.startImport",
        "pinecone.upsertVectors",
      ].sort(),
    );
  });

  // The SDK's TaskRegistry stores retry options in snake_case with
  // backoffScaling renamed to factor; normalize our expected Retry to match.
  const norm = (r: Retry) => ({
    max_retries: r.maxRetries,
    wait_duration_ms: r.waitDurationMs,
    factor: r.backoffScaling,
  });

  it.each([
    ["pinecone.provisionIndex", PINECONE_PROVISION_RETRY],
    ["pinecone.deleteIndex", PINECONE_RETRY],
    ["pinecone.createNamespace", PINECONE_RETRY],
    ["pinecone.listNamespaces", PINECONE_RETRY],
    ["pinecone.deleteNamespace", PINECONE_RETRY],
    ["pinecone.upsertVectors", PINECONE_RETRY],
    ["pinecone.fetchVectors", PINECONE_RETRY],
    ["pinecone.deleteVectors", PINECONE_RETRY],
    ["pinecone.search", PINECONE_RETRY],
    ["pinecone.startImport", PINECONE_NO_RETRY],
    ["pinecone.awaitImport", PINECONE_IMPORT_RETRY],
    ["pinecone.cancelImport", PINECONE_RETRY],
  ] as const)("binds %s to its retry policy", (name, retry: Retry) => {
    expect(byName.get(name)).toEqual(norm(retry));
  });
});
