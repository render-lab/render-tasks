// JSON-serializable DTOs for the email.* tasks.

export interface SendInput {
  /** Recipient address, or a list of addresses. */
  to: string | string[];
  /** Sender address (a verified domain/sender for the provider). */
  from: string;
  subject: string;
  /** Plain-text body. Provide `text`, `html`, or both. */
  text?: string;
  /** HTML body. Provide `text`, `html`, or both. */
  html?: string;
  /** Optional Reply-To address. */
  replyTo?: string;
  /** Optional extra headers (e.g. a correlation header for `awaitReply`). */
  headers?: Record<string, string>;
}

export interface SendResult {
  /** Provider message id, or null when it fell back to console (no key set). */
  id: string | null;
  /** true if handed to the provider; false if it fell back to console. */
  delivered: boolean;
}

export interface TemplateInput {
  /** Subject line with `{{var}}` placeholders. */
  subject: string;
  /** Body with `{{var}}` placeholders; one paragraph per line in the HTML. */
  body: string;
  /** Values substituted into `{{var}}` placeholders. */
  data?: Record<string, string | number | boolean>;
}

export interface TemplateResult {
  subject: string;
  /** Plain-text render of the body. */
  text: string;
  /** Minimal HTML render (`<p>` per line, escaped). */
  html: string;
}

export interface AwaitReplyInput {
  /** The address the original message was sent to / from which a reply is expected. */
  toAddress: string;
  /** Correlation id used to match the reply to the original message. */
  correlationId: string;
  /** Only consider replies received at/after this ISO timestamp. */
  sinceISO?: string;
}

/** A single reply, as returned by an inbox port. */
export interface ReplyDTO {
  from: string;
  text: string;
  receivedAt: string;
}

export interface AwaitReplyResult {
  replied: true;
  from: string;
  text: string;
  receivedAt: string;
}

export interface SendBatchInput {
  /** Up to 100 messages sent in a single Resend batch call. */
  messages: SendInput[];
}

export interface SendBatchResult {
  /** Provider message ids, in order. Empty on the console fallback (no key set). */
  ids: string[];
}

export interface CreateBroadcastInput {
  /** Audience the broadcast targets. */
  audienceId: string;
  /** Sender address (a verified domain/sender). */
  from: string;
  subject: string;
  /** HTML body. Provide `html`, `text`, or both. */
  html?: string;
  /** Plain-text body. Provide `html`, `text`, or both. */
  text?: string;
  /** Optional internal name (shown in the Resend dashboard). */
  name?: string;
  /** Optional Reply-To address. */
  replyTo?: string;
}

/** A created or dispatched broadcast — its provider id. */
export interface BroadcastResult {
  id: string;
}

export interface SendBroadcastInput {
  /** Id of a broadcast created via `resend.createBroadcast`. */
  id: string;
  /**
   * Optional schedule. ISO 8601 timestamp or natural language ("in 1 hour"),
   * passed through as Resend `scheduled_at`. Sends immediately when omitted.
   */
  scheduledAt?: string;
}

export interface AddContactInput {
  /** Audience to add the contact to. */
  audienceId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  /** Whether the contact is unsubscribed. Defaults to Resend's default (false). */
  unsubscribed?: boolean;
}

/** A created contact — its provider id. */
export interface ContactResult {
  id: string;
}

/** `resend.listAudiences` takes no input. */
export type ListAudiencesInput = Record<string, never>;

/** A single audience, mapped to a plain DTO. */
export interface AudienceDTO {
  id: string;
  name: string;
}

export interface DeliveryStatusInput {
  /** Provider message id returned by `resend.send`. */
  id: string;
}

export interface DeliveryStatusResult {
  id: string;
  /** Latest delivery event (Resend `last_event`, e.g. "delivered", "bounced"). */
  status: string;
  /** Same as `status`; present when Resend reports a `last_event`. */
  lastEvent?: string;
}

export interface VerifyWebhookInput {
  /** Raw request body, exactly as received (verbatim — do not re-serialize). */
  payload: string;
  /** Svix signature headers sent by Resend. */
  headers: {
    "svix-id": string;
    "svix-timestamp": string;
    "svix-signature": string;
  };
  /**
   * Signing secret (`whsec_…`). Defaults to `RESEND_WEBHOOK_SECRET`.
   * Read lazily inside the impl, never at import.
   */
  secret?: string;
}

export interface VerifyWebhookResult {
  /** Event resource id (email id when present, else the Svix message id). */
  id: string;
  /** Event type, e.g. "email.delivered", "email.bounced". */
  type: string;
  /** Always true — the impl throws when the signature does not verify. */
  verified: true;
  /** The verified event `data` payload (JSON-parsed). */
  data: unknown;
}
