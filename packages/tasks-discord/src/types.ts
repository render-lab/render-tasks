// JSON-serializable DTOs for the discord.* tasks.

export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };

export interface PostMessageInput {
  /** Channel id the bot can post to. */
  channelId: string;
  /** Message content (Discord markdown). */
  content: string;
  /** Discord action rows (e.g. button components). */
  components?: Json[];
}

/** Reference to a posted message. */
export interface MessageRef {
  messageId: string;
  channelId: string;
}

export interface CreateThreadInput {
  channelId: string;
  /** Thread name. */
  name: string;
  /** When set, start the thread from this existing message. */
  messageId?: string;
}

/** Reference to a created thread. */
export interface ThreadRef {
  threadId: string;
}

export interface AwaitButtonInput {
  /** Message whose button clicks to watch for. */
  messageId: string;
  /** Wait for a specific button custom_id; any click resolves if omitted. */
  customId?: string;
}

export interface AwaitButtonResult {
  clicked: true;
  userId: string;
  customId: string;
}
