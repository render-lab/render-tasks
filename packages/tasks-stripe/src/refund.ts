import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { RefundInput, RefundResult } from "./types.js";

/**
 * Raw implementation of stripe.refund. Issues a refund against a charge or a
 * payment intent. A pure writer — dry-run behavior belongs in the caller.
 */
export async function refundImpl(
  ctx: TaskContext,
  input: RefundInput,
  deps: StripeDeps = defaultDeps,
): Promise<RefundResult> {
  return deps.stripe.createRefund(input);
}

/** Refund a charge or payment intent. */
export const refund = task(
  { name: "stripe.refund", retry: STRIPE_RETRY },
  refundImpl,
);
