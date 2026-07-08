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
