/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface DunningInput {
  invoiceId?: string;
  maxAttempts?: number;
  slackChannel?: string;
}

export interface DunningConfig {
  invoiceId: string;
  maxAttempts: number;
  slackChannel: string;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * `invoiceId` is required: it is the failed invoice to run a dunning turn
 * against. In production a trigger (a Stripe `invoice.payment_failed` webhook)
 * supplies it per run; for local dev set DUNNING_INVOICE_ID in .env.
 */
export function loadConfig(
  input: DunningInput = {},
  env: NodeJS.ProcessEnv = process.env,
): DunningConfig {
  const invoiceId = input.invoiceId ?? env.DUNNING_INVOICE_ID;
  if (!invoiceId) {
    throw new Error(
      "No invoice configured. Set DUNNING_INVOICE_ID or pass { invoiceId } to dunning.runDunning.",
    );
  }
  return {
    invoiceId,
    maxAttempts: input.maxAttempts ?? numberFromEnv(env.DUNNING_MAX_ATTEMPTS, 4),
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#billing",
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}
