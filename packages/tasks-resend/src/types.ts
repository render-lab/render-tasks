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
