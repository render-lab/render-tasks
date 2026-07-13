/** Per-run input to supportDataOps.run. Exactly one of startTime/cursor. */
export interface SupportDataOpsInput {
  /** Idempotency key. A UUID, reused as the Snowflake request ID for the run. */
  runId: string;
  /** Unix seconds for the first incremental-export page. Mutually exclusive with cursor. */
  startTime?: number;
  /** Opaque Zendesk cursor for a follow-on page. Mutually exclusive with startTime. */
  cursor?: string;
  /** Overrides SUPPORT_ALERT_TO for this run. Urgent tickets alert here. */
  alertTo?: string;
}

export interface SupportDataOpsConfig {
  runId: string;
  exportInput: { startTime: number } | { cursor: string };
  salesforceObject: string;
  salesforceExternalIdField: string;
  snowflakeTable: string;
  alertTo: string | null;
  alertFrom: string | null;
  alertMessagingServiceSid: string | null;
  model: string | undefined;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve run config from per-run input, then environment, then defaults.
 *
 * The workflow reconciles ONE Zendesk incremental-export page per run. The
 * caller owns the cursor: pass `startTime` to begin a stream, then feed each
 * returned `nextCursor` back as `cursor`. `runId` must be a UUID; it flows
 * unchanged to Snowflake as the request ID so a retried run dedupes rather than
 * double-inserting.
 */
export function loadConfig(
  input: SupportDataOpsInput,
  env: NodeJS.ProcessEnv = process.env,
): SupportDataOpsConfig {
  const hasStartTime = input.startTime !== undefined;
  const hasCursor = input.cursor !== undefined;
  if (hasStartTime === hasCursor) {
    throw new Error(
      "Provide exactly one of startTime or cursor to supportDataOps.run.",
    );
  }
  if (!input.runId || !UUID_RE.test(input.runId)) {
    throw new Error("runId must be a valid UUID.");
  }

  const exportInput: { startTime: number } | { cursor: string } = hasCursor
    ? { cursor: input.cursor! }
    : { startTime: input.startTime! };

  const alertTo = input.alertTo || env.SUPPORT_ALERT_TO || null;
  const alertFrom = env.TWILIO_FROM || null;
  const alertMessagingServiceSid = env.TWILIO_MESSAGING_SERVICE_SID || null;
  if (alertTo && !alertFrom && !alertMessagingServiceSid) {
    throw new Error(
      "Alerting is configured (SUPPORT_ALERT_TO) but neither TWILIO_FROM nor " +
        "TWILIO_MESSAGING_SERVICE_SID is set.",
    );
  }

  return {
    runId: input.runId,
    exportInput,
    salesforceObject: env.SUPPORT_SALESFORCE_OBJECT || "Case",
    salesforceExternalIdField:
      env.SUPPORT_SALESFORCE_EXTERNAL_ID_FIELD || "Zendesk_Ticket_ID__c",
    snowflakeTable: env.SUPPORT_SNOWFLAKE_TABLE || "SUPPORT_TICKET_EVENTS",
    alertTo,
    alertFrom,
    alertMessagingServiceSid,
    model: env.LLM_MODEL || undefined,
  };
}
