import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { incrementalExportTicketsImpl } from "@render-lab/tasks-zendesk";
import { classifyImpl } from "@render-lab/tasks-llm";
import { upsertRecordImpl } from "@render-lab/tasks-salesforce";
import { insertRowsImpl } from "@render-lab/tasks-snowflake";
import { sendMessageImpl } from "@render-lab/tasks-twilio";
import {
  runSupportDataOps,
  type SupportDataOpsOperations,
} from "../src/pipeline.js";

// Opt-in only: hits Zendesk, the configured LLM, Salesforce, Snowflake, and
// (optionally) Twilio with real credentials and bills against them. Never runs
// without RUN_LIVE=1 and explicit approval.
//
// SAFETY: writes go ONLY to dedicated live resources. The test refuses to run
// unless every dedicated-resource variable is set — it never falls back to the
// production Salesforce object or Snowflake table defaults.
describe.skipIf(!process.env.RUN_LIVE)("support-data-ops live", () => {
  const startTimeRaw = process.env.SUPPORT_LIVE_START_TIME;
  const runId = process.env.SUPPORT_LIVE_RUN_ID;
  // These must be pointed at dedicated sandbox resources before any write.
  const dedicatedObject = process.env.SUPPORT_SALESFORCE_OBJECT;
  const dedicatedTable = process.env.SUPPORT_SNOWFLAKE_TABLE;
  const sendAlert = process.env.SUPPORT_LIVE_SEND_ALERT === "1";

  const missing = [
    ["SUPPORT_LIVE_START_TIME", startTimeRaw],
    ["SUPPORT_LIVE_RUN_ID", runId],
    ["SUPPORT_SALESFORCE_OBJECT (dedicated sandbox)", dedicatedObject],
    ["SUPPORT_SNOWFLAKE_TABLE (dedicated test table)", dedicatedTable],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  const ready = missing.length === 0;

  const operations: SupportDataOpsOperations = {
    exportTickets: (input) => incrementalExportTicketsImpl(fakeCtx(), input),
    classify: (input) => classifyImpl(fakeCtx(), input),
    upsertSalesforce: (input) => upsertRecordImpl(fakeCtx(), input),
    insertSnowflake: (input) => insertRowsImpl(fakeCtx(), input),
    sendTwilio: (input) => sendMessageImpl(fakeCtx(), input),
  };

  it.skipIf(!ready)(
    `reconciles one live Zendesk page (missing: ${missing.join(", ") || "none"})`,
    async () => {
      const result = await runSupportDataOps(
        fakeCtx(),
        {
          runId: runId!,
          startTime: Number(startTimeRaw),
          alertTo: sendAlert ? process.env.SUPPORT_ALERT_TO : undefined,
        },
        operations,
      );
      expect(result.runId).toBe(runId);
      expect(typeof result.nextCursor).toBe("string");
      expect(result.warehouseRows).toBe(result.processed.length);
      for (const ticket of result.processed) {
        expect(ticket.salesforceRecordId).toBeTruthy();
        expect(["urgent", "normal"]).toContain(ticket.urgency);
      }
    },
    120_000,
  );
});
