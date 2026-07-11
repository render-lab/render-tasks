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

export interface EditMessageInput {
  /** Channel the message lives in. */
  channelId: string;
  /** Message to edit. */
  messageId: string;
  /** New message content (Discord markdown). */
  content: string;
  /** Replacement action rows (e.g. button components). */
  components?: Json[];
}

/** Reference to the edited message. */
export interface EditMessageResult {
  id: string;
}

export interface AddReactionInput {
  /** Channel the message lives in. */
  channelId: string;
  /** Message to react to. */
  messageId: string;
  /** Emoji: a unicode emoji, or a custom emoji as `name:id`. */
  emoji: string;
}

export interface AddReactionResult {
  ok: true;
}

export interface AwaitReactionInput {
  /** Channel the message lives in. */
  channelId: string;
  /** Message whose reactions to watch for. */
  messageId: string;
  /** Emoji to wait for: a unicode emoji, or a custom emoji as `name:id`. */
  emoji: string;
  /** Wait for a reaction from a specific user; any reactor resolves if omitted. */
  userId?: string;
}

export interface AwaitReactionResult {
  reacted: true;
  userId: string;
}

export interface CreateWebhookMessageInput {
  /** Full Discord webhook URL to post to. */
  webhookUrl: string;
  /** Message content (Discord markdown). */
  content: string;
  /** Override the webhook's display name for this message. */
  username?: string;
}

export interface CreateWebhookMessageResult {
  ok: true;
}

export interface ListMessagesInput {
  /** Channel to read messages from. */
  channelId: string;
  /** Max messages to return (Discord caps at 100; defaults to 50). */
  limit?: number;
}

/** A message read back from a channel, mapped to a plain DTO. */
export interface DiscordMessage {
  id: string;
  authorId: string;
  content: string;
  /** ISO 8601 timestamp of when the message was sent. */
  timestamp: string;
}
