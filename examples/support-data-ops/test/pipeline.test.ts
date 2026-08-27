import { fakeCtx } from "@render-lab/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classifyImpl } from "@render-lab/tasks-llm";
import { incrementalExportTicketsImpl } from "@render-lab/tasks-zendesk";
import { upsertRecordImpl } from "@render-lab/tasks-salesforce";
import { insertRowsImpl } from "@render-lab/tasks-snowflake";
import { sendMessageImpl } from "@render-lab/tasks-twilio";
import type { ChatFn, ClassifyInput, ClassifyResult } from "@render-lab/tasks-llm";
import type {
  IncrementalTicketPage,
  ZendeskDeps,
  ZendeskTicket,
} from "@render-lab/tasks-zendesk";
import type {
  SalesforceDeps,
  UpsertRecordInput,
} from "@render-lab/tasks-salesforce";
import type { SnowflakeDeps } from "@render-lab/tasks-snowflake";
import type {
  SendMessageInput,
  TwilioDeps,
  TwilioMessage,
} from "@render-lab/tasks-twilio";
import { loadConfig, type SupportDataOpsInput } from "../src/config.js";
import {
  runSupportDataOps,
  type SupportDataOpsOperations,
} from "../src/pipeline.js";

const RUN_ID = "11111111-2222-4333-8444-555555555555";

function makeTicket(over: Partial<ZendeskTicket>): ZendeskTicket {
  return {
    id: 1,
    subject: "subject",
    description: "description",
    status: "open",
    priority: "normal",
    requesterId: null,
    assigneeId: null,
    organizationId: null,
    tags: [],
    createdAt: "2026-07-13T08:00:00Z",
    updatedAt: "2026-07-13T08:00:00Z",
    customFields: [],
    ...over,
  };
}

const URGENT = makeTicket({
  id: 42,
  subject: "Production outage",
  description: "Everything is down",
  status: "open",
  priority: "urgent",
  updatedAt: "2026-07-13T08:30:00Z",
});
const NORMAL = makeTicket({
  id: 7,
  subject: "Billing question",
  description: "How do refunds work?",
  status: "pending",
  priority: "low",
  updatedAt: "2026-07-13T08:31:00Z",
});

const PAGE: IncrementalTicketPage = {
  tickets: [URGENT, NORMAL],
  nextCursor: "cursor-next",
  endOfStream: false,
};

/** A chat fake that classifies by the ticket subject baked into the prompt. */
const chat: ChatFn = async (req) => ({
  text: JSON.stringify({
    labels: [
      req.messages[0]!.content.includes("Production outage")
        ? "urgent"
        : "normal",
    ],
    reasoning: "auto",
  }),
  model: "fake/model",
  provider: "anthropic",
});

interface Fakes {
  operations: SupportDataOpsOperations;
  zendeskExport: ReturnType<typeof vi.fn>;
  classifySpy: ReturnType<typeof vi.fn>;
  salesforceUpsert: ReturnType<typeof vi.fn>;
  snowflakeSubmit: ReturnType<typeof vi.fn>;
  twilioSend: ReturnType<typeof vi.fn>;
}

function makeFakes(page: IncrementalTicketPage = PAGE): Fakes {
  const zendeskExport = vi.fn(async () => page);
  const zendeskDeps = {
    zendesk: { incrementalExportTickets: zendeskExport },
  } as unknown as ZendeskDeps;

  const classifySpy = vi.fn((input: ClassifyInput) => classifyImpl(fakeCtx(), input, { chat }));

  const salesforceUpsert = vi.fn(async (input: UpsertRecordInput) => ({
    id: `sf-${input.externalId}`,
    created: true,
  }));
  const salesforceDeps = {
    salesforce: { upsertRecord: salesforceUpsert },
  } as unknown as SalesforceDeps;

  const snowflakeSubmit = vi.fn(async () => ({ statementHandle: "handle-1" }));
  const snowflakeDeps = {
    snowflake: { submit: snowflakeSubmit },
  } as unknown as SnowflakeDeps;

  const twilioSend = vi.fn(
    async (input: SendMessageInput): Promise<TwilioMessage> => ({
      sid: "SM1",
      from: input.from ?? "svc",
      to: input.to,
      body: input.body,
      status: "queued",
      direction: "outbound-api",
      errorCode: null,
      errorMessage: null,
      dateCreated: null,
      dateUpdated: null,
      dateSent: null,
      numSegments: "1",
      price: null,
      priceUnit: null,
    }),
  );
  const twilioDeps = {
    twilio: { sendMessage: twilioSend },
  } as unknown as TwilioDeps;

  const operations: SupportDataOpsOperations = {
    exportTickets: (input) => incrementalExportTicketsImpl(fakeCtx(), input, zendeskDeps),
    classify: (input) => classifySpy(input),
    upsertSalesforce: (input) => upsertRecordImpl(fakeCtx(), input, salesforceDeps),
    insertSnowflake: (input) => insertRowsImpl(fakeCtx(), input, snowflakeDeps),
    sendTwilio: (input) => sendMessageImpl(fakeCtx(), input, twilioDeps),
  };

  return {
    operations,
    zendeskExport,
    classifySpy,
    salesforceUpsert,
    snowflakeSubmit,
    twilioSend,
  };
}

describe("support-data-ops config", () => {
  it("requires exactly one of startTime and cursor", () => {
    expect(() => loadConfig({ runId: RUN_ID }, {})).toThrow(
      /exactly one of startTime or cursor/,
    );
    expect(() =>
      loadConfig({ runId: RUN_ID, startTime: 1, cursor: "c" }, {}),
    ).toThrow(/exactly one of startTime or cursor/);
  });

  it("requires a valid UUID runId", () => {
    expect(() => loadConfig({ runId: "not-a-uuid", startTime: 1 }, {})).toThrow(
      /valid UUID/,
    );
  });

  it("applies documented defaults", () => {
    const cfg = loadConfig({ runId: RUN_ID, startTime: 100 }, {});
    expect(cfg.exportInput).toEqual({ startTime: 100 });
    expect(cfg.salesforceObject).toBe("Case");
    expect(cfg.salesforceExternalIdField).toBe("Zendesk_Ticket_ID__c");
    expect(cfg.snowflakeTable).toBe("SUPPORT_TICKET_EVENTS");
    expect(cfg.alertTo).toBeNull();
    expect(cfg.model).toBeUndefined();
  });

  it("rejects alerting without a Twilio sender", () => {
    expect(() =>
      loadConfig({ runId: RUN_ID, startTime: 1, alertTo: "+15550000000" }, {}),
    ).toThrow(/TWILIO_FROM/);
  });
});

describe("runSupportDataOps composition", () => {
  beforeEach(() => {
    vi.stubEnv("TWILIO_FROM", "+15550000000");
    vi.stubEnv("TWILIO_MESSAGING_SERVICE_SID", "");
    vi.stubEnv("SUPPORT_ALERT_TO", "");
    vi.stubEnv("SUPPORT_SALESFORCE_OBJECT", "");
    vi.stubEnv("SUPPORT_SALESFORCE_EXTERNAL_ID_FIELD", "");
    vi.stubEnv("SUPPORT_SNOWFLAKE_TABLE", "");
    vi.stubEnv("LLM_MODEL", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const input: SupportDataOpsInput = {
    runId: RUN_ID,
    startTime: 1_752_393_600,
    alertTo: "+15551234567",
  };

  it("classifies, upserts, warehouses, and alerts only urgent tickets", async () => {
    const f = makeFakes();
    const result = await runSupportDataOps(fakeCtx(), input, f.operations);

    // Zendesk read once with the start-time page.
    expect(f.zendeskExport).toHaveBeenCalledTimes(1);

    // Every classify call uses the fixed label set and maxLabels 1.
    expect(f.classifySpy).toHaveBeenCalledTimes(2);
    for (const call of f.classifySpy.mock.calls) {
      const arg = call[0] as ClassifyInput;
      expect(arg.labels.map((l) => l.name)).toEqual(["urgent", "normal"]);
      expect(arg.maxLabels).toBe(1);
    }

    // Salesforce upsert keyed on the Zendesk ticket ID string.
    expect(f.salesforceUpsert).toHaveBeenCalledTimes(2);
    const urgentUpsert = f.salesforceUpsert.mock.calls.find(
      (c) => (c[0] as UpsertRecordInput).externalId === "42",
    )?.[0] as UpsertRecordInput;
    expect(urgentUpsert.object).toBe("Case");
    expect(urgentUpsert.externalIdField).toBe("Zendesk_Ticket_ID__c");
    expect(urgentUpsert.fields.Zendesk_Ticket_ID__c).toBe("42");

    // Snowflake insert happens once, carrying runId unchanged as requestId.
    expect(f.snowflakeSubmit).toHaveBeenCalledTimes(1);
    expect(f.snowflakeSubmit.mock.calls[0]![0].requestId).toBe(RUN_ID);

    // Twilio alert only for the urgent ticket.
    expect(f.twilioSend).toHaveBeenCalledTimes(1);
    const sent = f.twilioSend.mock.calls[0]![0] as SendMessageInput;
    expect(sent.to).toBe("+15551234567");
    expect(sent.body).toContain("42");
    expect(sent.body).toContain("Production outage");
    expect(sent.body).toContain("sf-42");

    // Result maps urgency, alert state, and preserves the cursor handoff.
    expect(result.runId).toBe(RUN_ID);
    expect(result.nextCursor).toBe("cursor-next");
    expect(result.endOfStream).toBe(false);
    expect(result.warehouseRows).toBe(2);
    expect(result.processed).toEqual([
      {
        ticketId: 42,
        urgency: "urgent",
        salesforceRecordId: "sf-42",
        alerted: true,
      },
      {
        ticketId: 7,
        urgency: "normal",
        salesforceRecordId: "sf-7",
        alerted: false,
      },
    ]);
  });

  it("reuses the run ID as the stable external key on replay", async () => {
    const first = makeFakes();
    await runSupportDataOps(fakeCtx(), input, first.operations);
    const second = makeFakes();
    await runSupportDataOps(fakeCtx(), input, second.operations);

    const firstExternal = (
      first.salesforceUpsert.mock.calls.map(
        (c) => c[0] as UpsertRecordInput,
      )
    ).map((i) => i.externalId);
    const secondExternal = (
      second.salesforceUpsert.mock.calls.map(
        (c) => c[0] as UpsertRecordInput,
      )
    ).map((i) => i.externalId);
    expect(secondExternal).toEqual(firstExternal);

    expect(second.snowflakeSubmit.mock.calls[0]![0].requestId).toBe(
      first.snowflakeSubmit.mock.calls[0]![0].requestId,
    );
    expect(second.snowflakeSubmit.mock.calls[0]![0].requestId).toBe(RUN_ID);
  });

  it("maps the fake urgent and normal labels to matching urgency", async () => {
    const f = makeFakes();
    const result = await runSupportDataOps(fakeCtx(), input, f.operations);
    expect(result.processed.map((p) => p.urgency)).toEqual(["urgent", "normal"]);
  });

  it.each([
    ["an empty label list", [] as string[]],
    ["multiple labels", ["urgent", "normal"]],
    ["an unknown label", ["mystery"]],
  ])("rejects %s from the classifier", async (_name, labels) => {
    const f = makeFakes({
      tickets: [URGENT],
      nextCursor: "c",
      endOfStream: true,
    });
    const operations: SupportDataOpsOperations = {
      ...f.operations,
      classify: async (): Promise<ClassifyResult> => ({
        labels,
        model: "fake/model",
      }),
    };
    await expect(runSupportDataOps(fakeCtx(), input, operations)).rejects.toThrow(
      "Support classification returned no single urgency label",
    );
  });

  it("skips Twilio when no alert destination is configured", async () => {
    const f = makeFakes();
    const result = await runSupportDataOps(
      fakeCtx(),
      { runId: RUN_ID, startTime: 1_752_393_600 },
      f.operations,
    );
    expect(f.twilioSend).not.toHaveBeenCalled();
    expect(result.processed.every((p) => !p.alerted)).toBe(true);
  });
});
