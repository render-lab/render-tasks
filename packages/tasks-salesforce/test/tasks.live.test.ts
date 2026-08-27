import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { getRecordImpl } from "../src/getRecord.js";
import { queryRecordsImpl } from "../src/queryRecords.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 with real SALESFORCE_INSTANCE_URL and
// SALESFORCE_ACCESS_TOKEN. Read-only: it never creates, updates, deletes, or
// submits bulk work.
describe.skipIf(!process.env.RUN_LIVE)("salesforce live", () => {
  it("reads a single record through the default port", async () => {
    const object = process.env.SALESFORCE_LIVE_OBJECT ?? "Account";
    const recordId = process.env.SALESFORCE_LIVE_RECORD_ID;
    if (!recordId) {
      throw new Error("SALESFORCE_LIVE_RECORD_ID is required for the live read test.");
    }
    const record = await getRecordImpl(fakeCtx(), { object, recordId });
    expect(record.id).toBe(recordId);
    expect(record.object).toBe(object);
  });

  it("runs a bounded SOQL query", async () => {
    const object = process.env.SALESFORCE_LIVE_OBJECT ?? "Account";
    const result = await queryRecordsImpl(fakeCtx(), {
      soql: `SELECT Id FROM ${object} LIMIT 1`,
    });
    expect(Array.isArray(result.records)).toBe(true);
    expect(typeof result.totalSize).toBe("number");
  });
});
