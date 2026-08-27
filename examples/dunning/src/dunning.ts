import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { getFailedInvoice, dunningStep } from "@render-lab/tasks-stripe";
import type { DunningOutcome } from "@render-lab/tasks-stripe";
import { postMessage } from "@render-lab/tasks-slack";
import { loadConfig, type DunningInput } from "./config.js";

export interface DunningSummary {
  invoiceId: string;
  outcome: DunningOutcome;
  attemptCount: number;
  alerted: boolean;
}

/** Slack copy per outcome — recovered is FYI, exhausted needs a human. */
const OUTCOME_COPY: Record<DunningOutcome, { emoji: string; headline: string }> = {
  recovered: { emoji: ":white_check_mark:", headline: "Payment recovered" },
  retrying: { emoji: ":hourglass_flowing_sand:", headline: "Payment retrying" },
  exhausted: { emoji: ":rotating_light:", headline: "Dunning exhausted" },
};

/**
 * dunning.runDunning — the demo workflow. A few lines of glue composing two task
 * packages: read the failed invoice, attempt one durable dunning turn, then alert
 * Slack with a severity that tracks the outcome. Each `await` is a durable chained
 * run on its own instance with that package's retry policy, visible in the dashboard.
 */
export const runDunning = task(
  { name: "dunning.runDunning" },
  async function runDunning(ctx: TaskContext, input: DunningInput = {}): Promise<DunningSummary> {
    const cfg = loadConfig(input);

    // 1) Chained run: read the failed invoice as a JSON-serializable DTO.
    const invoice = await ctx.run(getFailedInvoice, { invoiceId: cfg.invoiceId });

    // 2) Chained run: attempt one dunning turn and classify the outcome.
    const step = await ctx.run(dunningStep, {
      invoiceId: invoice.id,
      maxAttempts: cfg.maxAttempts,
    });

    // 3) Chained run: alert Slack. Severity/copy tracks the outcome.
    const copy = OUTCOME_COPY[step.outcome];
    const amount = formatAmount(step.amountDue, step.currency);
    const context = [
      `Invoice: ${step.invoiceId}`,
      `Customer: ${invoice.customerId}`,
      `Amount due: ${amount}`,
      `Attempt: ${step.attemptCount}/${cfg.maxAttempts}`,
      `Outcome: ${step.outcome}`,
    ];
    if (step.hostedInvoiceUrl) {
      context.push(`Invoice page: ${step.hostedInvoiceUrl}`);
    }

    const { delivered } = await ctx.run(postMessage, {
      text: `${copy.emoji} ${copy.headline} — invoice ${step.invoiceId} (${step.outcome})`,
      title: copy.headline,
      context,
      channel: cfg.slackChannel,
    });

    return {
      invoiceId: step.invoiceId,
      outcome: step.outcome,
      attemptCount: step.attemptCount,
      alerted: delivered,
    };
  },
);

/** Stripe amounts are in the currency's minor unit (cents). Format for humans. */
function formatAmount(minorUnits: number, currency: string): string {
  return `${(minorUnits / 100).toFixed(2)} ${currency.toUpperCase()}`;
}
