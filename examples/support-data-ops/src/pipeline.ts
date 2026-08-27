import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  incrementalExportTickets,
  incrementalExportTicketsImpl,
} from "@render-lab/tasks-zendesk";
import { classify, classifyImpl } from "@render-lab/tasks-llm";
import { upsertRecord, upsertRecordImpl } from "@render-lab/tasks-salesforce";
import { insertRows, insertRowsImpl } from "@render-lab/tasks-snowflake";
import { sendMessage, sendMessageImpl } from "@render-lab/tasks-twilio";
import type { ZendeskTicket } from "@render-lab/tasks-zendesk";
import { loadConfig, type SupportDataOpsInput } from "./config.js";

export interface ProcessedTicket {
  ticketId: number;
  urgency: "urgent" | "normal";
  salesforceRecordId: string;
  alerted: boolean;
}

export interface SupportDataOpsResult {
  runId: string;
  processed: ProcessedTicket[];
  nextCursor: string;
  endOfStream: boolean;
  warehouseRows: number;
}

/**
 * An impl's signature with the context removed. The forwarding closures below
 * dispatch through ctx.run, so a dependency only needs the task's own input.
 */
type WithoutCtx<F> = F extends (ctx: TaskContext, ...args: infer A) => infer R
  ? (...args: A) => R
  : never;

/**
 * The seam that keeps orchestration hermetically testable: every package task
 * this workflow composes is reached through one injected operation. Tier 1
 * tests pass closures around each `*Impl` with fake vendor deps; production
 * passes `wrappedOperations`, which are the durable wrapped tasks.
 */
export interface SupportDataOpsOperations {
  exportTickets: WithoutCtx<typeof incrementalExportTicketsImpl>;
  classify: WithoutCtx<typeof classifyImpl>;
  upsertSalesforce: WithoutCtx<typeof upsertRecordImpl>;
  insertSnowflake: WithoutCtx<typeof insertRowsImpl>;
  sendTwilio: WithoutCtx<typeof sendMessageImpl>;
}

// A factory, not a constant: dispatching a wrapped task needs the calling
// task's context.
const wrappedOperations = (ctx: TaskContext): SupportDataOpsOperations => ({
  exportTickets: async (input) => ctx.run(incrementalExportTickets, input),
  classify: async (input) => ctx.run(classify, input),
  upsertSalesforce: async (input) => ctx.run(upsertRecord, input),
  insertSnowflake: async (input) => ctx.run(insertRows, input),
  sendTwilio: async (input) => ctx.run(sendMessage, input),
});

const SNOWFLAKE_COLUMNS = [
  "RUN_ID",
  "ZENDESK_TICKET_ID",
  "SALESFORCE_RECORD_ID",
  "URGENCY",
  "STATUS",
  "UPDATED_AT",
  "SUMMARY",
] as const;

/** Build the classifier prompt text from the fields that carry ticket urgency. */
function ticketText(ticket: ZendeskTicket): string {
  return [
    `Subject: ${ticket.subject}`,
    `Description: ${ticket.description}`,
    `Status: ${ticket.status}`,
    `Priority: ${ticket.priority ?? "none"}`,
    `Tags: ${ticket.tags.join(", ")}`,
  ].join("\n");
}

/**
 * supportDataOps.run — reconcile ONE Zendesk incremental-export page into
 * Salesforce, Snowflake, and (for urgent tickets) Twilio.
 *
 *   1. zendesk.incrementalExportTickets  one bounded cursor page
 *   2. llm.classify (per ticket)         urgent vs normal, exactly one label
 *   3. salesforce.upsertRecord           idempotent external-ID upsert
 *   4. snowflake.insertRows (once)       one bind-safe row per ticket, runId as requestId
 *   5. twilio.sendMessage (urgent only)  a single alert, zero retries
 *
 * The caller owns the cursor: the result's `nextCursor`/`endOfStream` decide
 * whether to schedule the next run. Reusing the same `runId` keeps the run
 * idempotent — the Salesforce external ID and Snowflake request ID are stable.
 */
export async function runSupportDataOps(
  ctx: TaskContext,
  input: SupportDataOpsInput,
  operations: SupportDataOpsOperations,
): Promise<SupportDataOpsResult> {
  const config = loadConfig(input);

  // 1) Read exactly one incremental-export page. endOfStream, not the ticket
  //    count, tells the caller when the stream is drained.
  const page = await operations.exportTickets(config.exportInput);

  const processed: ProcessedTicket[] = [];
  const rows: (string | number | boolean | null)[][] = [];

  for (const ticket of page.tickets) {
    // 2) Classify urgency. We demand exactly one label from the fixed set;
    //    an empty, multiple, or unknown result is a hard error rather than a
    //    silent default.
    const classification = await operations.classify({
      text: ticketText(ticket),
      labels: [{ name: "urgent" }, { name: "normal" }],
      maxLabels: 1,
      model: config.model,
    });
    const urgency = resolveUrgency(classification.labels);
    const summary = classification.reasoning ?? ticket.subject;

    // 3) Upsert one Salesforce record keyed on the Zendesk ticket ID. Replaying
    //    the run converges on the same record.
    const externalId = String(ticket.id);
    const mutation = await operations.upsertSalesforce({
      object: config.salesforceObject,
      externalIdField: config.salesforceExternalIdField,
      externalId,
      fields: {
        Subject: ticket.subject,
        Description: ticket.description,
        Status: ticket.status,
        Priority: ticket.priority,
        Zendesk_Updated_At__c: ticket.updatedAt,
        [config.salesforceExternalIdField]: externalId,
      },
    });

    rows.push([
      config.runId,
      ticket.id,
      mutation.id,
      urgency,
      ticket.status,
      ticket.updatedAt,
      summary,
    ]);

    processed.push({
      ticketId: ticket.id,
      urgency,
      salesforceRecordId: mutation.id,
      alerted: false,
    });
  }

  // 4) Warehouse every reconciled ticket in one bind-safe insert. runId is the
  //    request ID so a retried run dedupes instead of double-inserting.
  if (rows.length > 0) {
    await operations.insertSnowflake({
      table: config.snowflakeTable,
      columns: [...SNOWFLAKE_COLUMNS],
      rows,
      requestId: config.runId,
    });
  }

  // 5) Alert on urgent tickets only, and only when a destination is configured.
  if (config.alertTo) {
    for (const entry of processed) {
      if (entry.urgency !== "urgent") continue;
      const ticket = page.tickets.find((t) => t.id === entry.ticketId)!;
      await operations.sendTwilio({
        to: config.alertTo,
        body:
          `Urgent Zendesk ticket #${entry.ticketId}: ${ticket.subject} ` +
          `(Salesforce ${entry.salesforceRecordId})`,
        from: config.alertFrom ?? undefined,
        messagingServiceSid: config.alertMessagingServiceSid ?? undefined,
      });
      entry.alerted = true;
    }
  }

  return {
    runId: config.runId,
    processed,
    nextCursor: page.nextCursor,
    endOfStream: page.endOfStream,
    warehouseRows: rows.length,
  };
}

/** Collapse the classifier's labels to one urgency, or fail loudly. */
function resolveUrgency(labels: string[]): "urgent" | "normal" {
  if (labels.length === 1) {
    const label = labels[0];
    if (label === "urgent" || label === "normal") {
      return label;
    }
  }
  throw new Error("Support classification returned no single urgency label");
}

/**
 * supportDataOps.run — wrapped durable task. Importing this module registers it
 * (and, transitively, every package task it composes) into the shared
 * TaskRegistry.
 */
export const run = task(
  { name: "supportDataOps.run" },
  async (ctx: TaskContext, input: SupportDataOpsInput): Promise<SupportDataOpsResult> =>
    runSupportDataOps(ctx, input, wrappedOperations(ctx)),
);
