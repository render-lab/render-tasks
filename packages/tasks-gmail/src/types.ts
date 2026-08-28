// JSON-serializable DTOs for the gmail.* tasks. Never return raw Gmail API
// responses across a task boundary — map them to these shapes in the port.

/** A Gmail message, flattened to the fields a workflow needs. */
export interface GmailMessage {
  id: string;
  threadId: string;
  /** The `From` header. */
  from: string;
  /** The `Subject` header. */
  subject: string;
  /** Gmail's short plaintext preview of the message body. */
  snippet: string;
  /** The `Date` header. */
  date: string;
}

/** GET /messages?q= — Gmail search syntax. */
export interface SearchInput {
  /** Gmail search query, e.g. "from:alice newer_than:7d". */
  query: string;
  /** Max messages to return. Default 20. */
  limit?: number;
}

/** POST /drafts — create a draft (base64url RFC822). */
export interface DraftInput {
  to: string;
  subject: string;
  body: string;
}

export interface DraftResult {
  draftId: string;
}

/** POST /messages/send — send a message (base64url RFC822). */
export interface SendInput {
  to: string;
  subject: string;
  body: string;
}

export interface SendResult {
  messageId: string;
}

/** POST /messages/{id}/modify — add/remove label ids. */
export interface LabelInput {
  messageId: string;
  addLabels?: string[];
  removeLabels?: string[];
}

export interface LabelResult {
  messageId: string;
}

/**
 * A full Gmail message — the metadata fields plus the `To` header and the
 * decoded plaintext body. `gmail.search` returns metadata-only `GmailMessage`s;
 * this is the full read via `gmail.getMessage`.
 */
export interface GmailFullMessage extends GmailMessage {
  /** The `To` header. */
  to: string;
  /** Decoded plaintext body (falls back to decoded HTML, then empty). */
  body: string;
}

/** GET /messages/{id}?format=full — read one full message. */
export interface GetMessageInput {
  id: string;
}

/** GET /threads/{id} — read a whole thread. */
export interface GetThreadInput {
  id: string;
}

/** A Gmail thread flattened to its member messages (metadata DTOs). */
export interface GmailThread {
  id: string;
  messages: GmailMessage[];
}

/** POST /messages/send — reply within a thread (base64url RFC822). */
export interface ReplyInput {
  /** Id of the message being replied to; its thread + headers are reused. */
  messageId: string;
  body: string;
}

/** POST /messages/send — forward a message to new recipients. */
export interface ForwardInput {
  /** Id of the message to forward. */
  messageId: string;
  /** New recipient(s), comma-separated. */
  to: string;
  /** Optional note prepended above the forwarded content. */
  note?: string;
}

/** Result of a `reply`/`forward` send: the new message and its thread. */
export interface ThreadReplyResult {
  messageId: string;
  threadId: string;
}

/** POST /labels — create a user label. */
export interface CreateLabelInput {
  name: string;
}

export interface CreateLabelResult {
  id: string;
  name: string;
}

/** POST /messages/{id}/modify — remove INBOX (archive). */
export interface ArchiveInput {
  messageId: string;
}

export interface ArchiveResult {
  messageId: string;
}

/** POST /messages/{id}/trash — move a message to the trash. */
export interface TrashInput {
  messageId: string;
}

export interface TrashResult {
  messageId: string;
}

/**
 * GET /messages?q=… — durably wait for a human reply. At least one of
 * `threadId`/`query` should be given so the poll targets the right conversation.
 */
export interface AwaitReplyInput {
  /** Match only replies in this thread (filtered client-side). */
  threadId?: string;
  /** Gmail search query, e.g. `from:alice`. Combined with `afterEpoch`. */
  query?: string;
  /** Only consider messages after this epoch time (milliseconds). */
  afterEpoch?: number;
}

/**
 * POST /drafts — draft a reply *inside* an existing thread.
 *
 * Gmail threads a draft only when three things hold together: the `threadId` is
 * on the draft's message, `References`/`In-Reply-To` are RFC 2822 compliant, and
 * the `Subject` matches the thread's. The task handles all three.
 */
export interface DraftReplyInput {
  /** Thread to draft into. */
  threadId: string;
  body: string;
  /**
   * Reply to this specific message instead of the thread's newest inbound one.
   * Use it when a thread has several inbound messages and the newest is not the
   * one being answered.
   */
  messageId?: string;
  /**
   * Address to send as, e.g. `devrel@example.com` or `DevRel <devrel@example.com>`.
   *
   * Without it Gmail uses the mailbox's default sending address, which is wrong
   * whenever the mail arrived at an alias: a reply to something addressed to the
   * alias would go out under the mailbox owner's own address, and the person
   * sending the draft has to notice and change it.
   *
   * Must be a verified send-as address on the mailbox. Gmail rejects anything
   * else rather than silently substituting the default.
   */
  from?: string;
}

export interface DraftReplyResult {
  draftId: string;
  threadId: string;
  /** The draft message's id, when the API returns one. */
  messageId?: string;
}

/** A Gmail label. `modifyLabels` takes ids, so a name has to be resolved first. */
export interface GmailLabel {
  id: string;
  name: string;
}

/** GET /labels — list every label on the account. Takes no input. */
export interface ListLabelsResult {
  labels: GmailLabel[];
}

/**
 * POST /threads/{id}/modify — add/remove label ids across a whole thread.
 *
 * Thread scope, unlike `gmail.label`, which is message-scoped: applying a label
 * to every message in a thread is what makes a "this thread is handled" marker
 * reliable.
 */
export interface LabelThreadInput {
  threadId: string;
  /** Label **ids**, not names. Resolve names with `gmail.listLabels`. */
  addLabels?: string[];
  removeLabels?: string[];
}

export interface LabelThreadResult {
  threadId: string;
}

/**
 * GET /threads/{id} plus a full read per message — a thread with decoded bodies.
 *
 * `gmail.getThread` returns metadata only, so reading a conversation meant N+1
 * calls at every call site. Bounded on purpose: a task's arguments and result
 * are capped at 4 MB, and a long thread of quoted replies can approach that.
 */
export interface GetFullThreadInput {
  id: string;
  /** Newest messages to read bodies for. Default 20. */
  maxMessages?: number;
  /** Truncate each body to this many characters. Default 20000. */
  maxBodyChars?: number;
}

export interface GmailFullThread {
  id: string;
  /** Oldest first, matching Gmail's own thread order. */
  messages: GmailFullMessage[];
  /** True when the caps dropped messages or shortened a body. */
  truncated: boolean;
}
