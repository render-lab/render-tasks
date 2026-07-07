/** The raw request a webhook adapter verifies (signature is over the raw body). */
export interface WebhookRequest {
  headers: Record<string, string>;
  rawBody: string;
}

/** Verified request handed to `map`: parsed body plus headers (for event type, etc.). */
export interface WebhookContext {
  headers: Record<string, string>;
  body: unknown;
}

/** A task dispatch a webhook resolves to. */
export interface WebhookDispatch {
  task: string;
  args: unknown[];
}

/**
 * A named inbound-webhook handler. `verify` checks the provider's signature over
 * the raw body; `map` turns a verified event into a task dispatch (or null to
 * ignore it — e.g. an event type you don't care about).
 */
export interface WebhookAdapter {
  verify(req: WebhookRequest): boolean;
  map(ctx: WebhookContext): WebhookDispatch | null;
}
