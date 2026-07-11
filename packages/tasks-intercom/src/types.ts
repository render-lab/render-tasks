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

/** A contact (user or lead), flattened into a JSON DTO. */
export interface Contact {
  id: string;
  /** Contact email, or null when unset. */
  email: string | null;
  /** Contact name, or null when unset. */
  name: string | null;
  /** Contact role, e.g. "user" or "lead". */
  role: string;
}

export interface SearchConversationsInput {
  /** Field to search on, e.g. "state", "open", "source.author.id". */
  field: string;
  /** Intercom search operator, e.g. "=", "!=", "IN", "~". */
  operator: string;
  /** Value to compare against. */
  value: string;
}

export interface AssignConversationInput {
  conversationId: string;
  /** Id of the admin performing the assignment (author of the part). */
  adminId: string;
  /** Id of the admin (or team) the conversation is assigned to. */
  assigneeId: string;
}

export interface CloseConversationInput {
  conversationId: string;
  /** Id of the admin closing the conversation (author of the part). */
  adminId: string;
}

export interface GetContactInput {
  contactId: string;
}

export interface UpdateContactInput {
  contactId: string;
  /** New email, when updating it. */
  email?: string;
  /** New name, when updating it. */
  name?: string;
  /** New phone, when updating it. */
  phone?: string;
  /** New role ("user" or "lead"), when updating it. */
  role?: string;
  /** Custom attributes to set/merge on the contact. */
  customAttributes?: Record<string, unknown>;
}

export interface AddNoteInput {
  conversationId: string;
  /** Id of the admin authoring the note. */
  adminId: string;
  /** Note body (internal, not visible to the contact). */
  body: string;
}

export interface AddNoteResult {
  conversationId: string;
  /** Id of the conversation part created by the note. */
  partId: string;
}
