import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getRecordImpl } from "../src/getRecord.js";
import { queryRecordsImpl } from "../src/queryRecords.js";
import { createRecordImpl } from "../src/createRecord.js";
import { updateRecordImpl } from "../src/updateRecord.js";
import { upsertRecordImpl } from "../src/upsertRecord.js";
import { deleteRecordImpl } from "../src/deleteRecord.js";
import { submitBulkIngestImpl } from "../src/submitBulkIngest.js";
import { submitBulkQueryImpl } from "../src/submitBulkQuery.js";
import { getBulkJobImpl } from "../src/getBulkJob.js";
import { awaitBulkJobImpl } from "../src/awaitBulkJob.js";
import { getBulkResultsImpl } from "../src/getBulkResults.js";
import { cancelBulkJobImpl } from "../src/cancelBulkJob.js";
import type { SalesforceDeps, SalesforcePort } from "../src/client.js";
import type {
  BulkJob,
  BulkJobRef,
  BulkResults,
  QueryRecordsResult,
  SalesforceRecord,
} from "../src/types.js";

const record: SalesforceRecord = {
  id: "001",
  object: "Account",
  fields: { Name: "Acme" },
};

const bulkRef = (state: BulkJobRef["state"]): BulkJobRef => ({
  id: "750",
  kind: "ingest",
  state,
});

const job = (state: BulkJob["state"]): BulkJob => ({
  id: "750",
  kind: "query",
  state,
  object: null,
  operation: "query",
  createdAt: "2026-07-13T08:00:00Z",
  processedRecords: 2,
  failedRecords: 0,
  errorMessage: null,
});

/**
 * A fully typed fake port. Every method rejects by default; each test overrides
 * only what it exercises. No `as any` / `as unknown` — `Promise<never>` is
 * assignable to every port method's return type, so `base` is a real
 * `SalesforcePort`.
 */
function fakePort(overrides: Partial<SalesforcePort>): SalesforcePort {
  const nope = (name: string) => async (): Promise<never> => {
    throw new Error(`port.${name} not stubbed`);
  };
  const base: SalesforcePort = {
    getRecord: nope("getRecord"),
    queryRecords: nope("queryRecords"),
    createRecord: nope("createRecord"),
    updateRecord: nope("updateRecord"),
    upsertRecord: nope("upsertRecord"),
    deleteRecord: nope("deleteRecord"),
    submitBulkIngest: nope("submitBulkIngest"),
    submitBulkQuery: nope("submitBulkQuery"),
    getBulkJob: nope("getBulkJob"),
    getBulkResults: nope("getBulkResults"),
    cancelBulkJob: nope("cancelBulkJob"),
  };
  return { ...base, ...overrides };
}

function deps(overrides: Partial<SalesforcePort>): SalesforceDeps {
  return { salesforce: fakePort(overrides) };
}

describe("getRecordImpl", () => {
  it("passes object, ID, and field selection to the port", async () => {
    const getRecord = vi.fn(async () => record);
    const result = await getRecordImpl(
      fakeCtx(),
      { object: "Account", recordId: "001", fields: ["Name"] },
      deps({ getRecord }),
    );
    expect(getRecord).toHaveBeenCalledWith("Account", "001", ["Name"]);
    expect(result).toEqual(record);
  });
});

describe("queryRecordsImpl", () => {
  it("preserves records and the opaque nextRecordsUrl", async () => {
    const page: QueryRecordsResult = {
      records: [record],
      totalSize: 1,
      done: false,
      nextRecordsUrl: "/services/data/v67.0/query/01g-2000",
    };
    const queryRecords = vi.fn(async () => page);
    const result = await queryRecordsImpl(fakeCtx(), { soql: "SELECT Id FROM Account" }, deps({ queryRecords }));
    expect(result.records).toEqual([record]);
    expect(result.nextRecordsUrl).toBe("/services/data/v67.0/query/01g-2000");
  });
});

describe("createRecordImpl", () => {
  it("returns id, object, and created: true", async () => {
    const createRecord = vi.fn(async () => ({ id: "001" }));
    const result = await createRecordImpl(
      fakeCtx(),
      { object: "Account", fields: { Name: "Acme" } },
      deps({ createRecord }),
    );
    expect(result).toEqual({ id: "001", object: "Account", created: true });
  });
});

describe("updateRecordImpl", () => {
  it("returns the convergent update result", async () => {
    const updateRecord = vi.fn(async () => undefined);
    const result = await updateRecordImpl(
      fakeCtx(),
      { object: "Account", recordId: "001", fields: { Name: "New" } },
      deps({ updateRecord }),
    );
    expect(result).toEqual({ id: "001", object: "Account", updated: true });
  });
});

describe("upsertRecordImpl", () => {
  it("preserves the port's created flag", async () => {
    const upsertRecord = vi.fn(async () => ({ id: "001", created: false }));
    const result = await upsertRecordImpl(
      fakeCtx(),
      {
        object: "Account",
        externalIdField: "ExternalId__c",
        externalId: "ext-1",
        fields: { Name: "Acme" },
      },
      deps({ upsertRecord }),
    );
    expect(result).toEqual({ id: "001", object: "Account", created: false });
  });
});

describe("deleteRecordImpl", () => {
  it("treats a successful port call as deleted", async () => {
    const deleteRecord = vi.fn(async () => undefined);
    const result = await deleteRecordImpl(
      fakeCtx(),
      { object: "Account", recordId: "001" },
      deps({ deleteRecord }),
    );
    expect(deleteRecord).toHaveBeenCalledWith({ object: "Account", recordId: "001" });
    expect(result).toEqual({ id: "001", object: "Account", deleted: true });
  });
});

describe("submitBulkIngestImpl", () => {
  it("requires an external ID field for upsert", async () => {
    const submitBulkIngest = vi.fn(async () => bulkRef("UploadComplete"));
    await expect(
      submitBulkIngestImpl(
        fakeCtx(),
        { object: "Account", operation: "upsert", csv: "Id\n001\n" },
        deps({ submitBulkIngest }),
      ),
    ).rejects.toThrow("externalIdFieldName");
    expect(submitBulkIngest).not.toHaveBeenCalled();
  });

  it("returns a job ref for a valid ingest", async () => {
    const submitBulkIngest = vi.fn(async () => bulkRef("UploadComplete"));
    const result = await submitBulkIngestImpl(
      fakeCtx(),
      { object: "Account", operation: "insert", csv: "Name\nAcme\n" },
      deps({ submitBulkIngest }),
    );
    expect(result).toEqual(bulkRef("UploadComplete"));
  });
});

describe("submitBulkQueryImpl", () => {
  it("defaults operation to query", async () => {
    const submitBulkQuery = vi.fn(async () => ({
      id: "750",
      kind: "query" as const,
      state: "UploadComplete" as const,
    }));
    await submitBulkQueryImpl(fakeCtx(), { soql: "SELECT Id FROM Account" }, deps({ submitBulkQuery }));
    expect(submitBulkQuery).toHaveBeenCalledWith(
      expect.objectContaining({ operation: "query" }),
    );
  });
});

describe("getBulkJobImpl", () => {
  it("preserves state and counters", async () => {
    const getBulkJob = vi.fn(async () => job("InProgress"));
    const result = await getBulkJobImpl(fakeCtx(), { jobId: "750", kind: "query" }, deps({ getBulkJob }));
    expect(result.state).toBe("InProgress");
    expect(result.processedRecords).toBe(2);
  });
});

describe("awaitBulkJobImpl", () => {
  it("polls pending jobs and returns completed jobs", async () => {
    const getBulkJob = vi
      .fn<() => Promise<BulkJob>>()
      .mockResolvedValueOnce(job("InProgress"))
      .mockResolvedValueOnce(job("JobComplete"));
    const d: SalesforceDeps = { salesforce: fakePort({ getBulkJob }) };
    await expect(awaitBulkJobImpl(fakeCtx(), { jobId: "750", kind: "query" }, d)).rejects.toThrow(
      "Salesforce bulk job 750 is InProgress",
    );
    await expect(awaitBulkJobImpl(fakeCtx(), { jobId: "750", kind: "query" }, d)).resolves.toEqual(
      job("JobComplete"),
    );
  });

  it("throws while Open and UploadComplete", async () => {
    for (const state of ["Open", "UploadComplete"] as const) {
      const getBulkJob = vi.fn(async () => job(state));
      await expect(
        awaitBulkJobImpl(fakeCtx(), { jobId: "750", kind: "query" }, deps({ getBulkJob })),
      ).rejects.toThrow(`Salesforce bulk job 750 is ${state}`);
    }
  });

  it("throws a terminal message containing the job ID for Aborted and Failed", async () => {
    for (const state of ["Aborted", "Failed"] as const) {
      const getBulkJob = vi.fn(async () => job(state));
      await expect(
        awaitBulkJobImpl(fakeCtx(), { jobId: "750", kind: "query" }, deps({ getBulkJob })),
      ).rejects.toThrow(/750 ended terminally with state/);
    }
  });
});

describe("getBulkResultsImpl", () => {
  it("applies 10,000-record and 3,500,000-byte defaults", async () => {
    const results: BulkResults = {
      jobId: "750",
      resultType: "query",
      csv: "Id\n001\n",
      nextLocator: null,
      recordCount: 1,
      byteCount: 7,
    };
    const getBulkResults = vi.fn(async () => results);
    await getBulkResultsImpl(
      fakeCtx(),
      { jobId: "750", kind: "query", resultType: "query" },
      deps({ getBulkResults }),
    );
    expect(getBulkResults).toHaveBeenCalledWith(
      expect.objectContaining({ maxRecords: 10_000, maxBytes: 3_500_000 }),
    );
  });
});

describe("cancelBulkJobImpl", () => {
  it("returns Aborted", async () => {
    const cancelBulkJob = vi.fn(async () => bulkRef("Aborted"));
    const result = await cancelBulkJobImpl(fakeCtx(), { jobId: "750", kind: "ingest" }, deps({ cancelBulkJob }));
    expect(result.state).toBe("Aborted");
  });
});
