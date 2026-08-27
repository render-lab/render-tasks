import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { ListSubscriptionsInput, SubscriptionDTO } from "./types.js";

/**
 * Raw implementation of stripe.listSubscriptions. Lists a customer's
 * subscriptions, optionally filtered by status, as JSON-serializable DTOs.
 */
export async function listSubscriptionsImpl(
  ctx: TaskContext,
  input: ListSubscriptionsInput,
  deps: StripeDeps = defaultDeps,
): Promise<SubscriptionDTO[]> {
  return deps.stripe.listSubscriptions(input);
}

/** List a customer's subscriptions. */
export const listSubscriptions = task(
  { name: "stripe.listSubscriptions", retry: STRIPE_RETRY },
  listSubscriptionsImpl,
);
