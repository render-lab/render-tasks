// JSON-serializable DTOs for the intercom.* tasks.

/** A single message/note in a conversation, flattened from Intercom parts. */
export interface ConversationPart {
  /** Author label (e.g. the admin/user name, or their role when unnamed). */
  author: string;
  /** The part body (may contain HTML as returned by Intercom). */
  body: string;
}

/** A support conversation, flattened into a JSON DTO. */
export interface Conversation {
  id: string;
  /** Conversation state, e.g. "open", "closed", "snoozed". */
  state: string;
  /** The primary contact id, or null when none is attached. */
  contactId: string | null;
  /** The opening message plus every reply/note, in order. */
  parts: ConversationPart[];
}

export interface GetConversationInput {
  conversationId: string;
}

export interface ReplyInput {
  conversationId: string;
  body: string;
  /** "comment" is a public reply (default); "note" is an internal note. */
  type?: "comment" | "note";
}

export interface ReplyResult {
  conversationId: string;
  /** Id of the conversation part created by the reply. */
  partId: string;
}

export interface TagUserInput {
  contactId: string;
  /** Tag id (or name) to apply to the contact. */
  tag: string;
}

export interface TagUserResult {
  contactId: string;
  tag: string;
}

export interface CreateTicketInput {
  title: string;
  description: string;
  /** Optional contact to associate the ticket with. */
  contactId?: string;
}

export interface CreateTicketResult {
  ticketId: string;
}
