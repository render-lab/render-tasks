import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { CancelSubscriptionInput, SubscriptionDTO } from "./types.js";

/**
 * Raw implementation of stripe.cancelSubscription. Cancels a subscription
 * immediately, or at the end of the current period when `atPeriodEnd` is set.
 * A pure writer — the caller decides which policy to apply.
 */
export async function cancelSubscriptionImpl(
  ctx: TaskContext,
  input: CancelSubscriptionInput,
  deps: StripeDeps = defaultDeps,
): Promise<SubscriptionDTO> {
  return deps.stripe.cancelSubscription(input);
}

/** Cancel a subscription now or at period end. */
export const cancelSubscription = task(
  { name: "stripe.cancelSubscription", retry: STRIPE_RETRY },
  cancelSubscriptionImpl,
);
