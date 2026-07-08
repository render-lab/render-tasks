// JSON-serializable DTOs for the slack.* tasks.

export type SlackJsonValue =
  | string
  | number
  | boolean
  | null
  | SlackJsonValue[]
  | { [key: string]: SlackJsonValue };

export type SlackBlock = { [key: string]: SlackJsonValue };
export type SlackAttachment = { [key: string]: SlackJsonValue };

export interface PostMessageInput {
  /** Message text. Incoming webhooks support Slack mrkdwn. */
  text: string;
  /** Optional title rendered as a Slack header block when `blocks` is omitted. */
  title?: string;
  /** Optional context items rendered as a Slack context block when `blocks` is omitted. */
  context?: string[];
  /** Optional Slack mrkdwn body rendered as a section block when `blocks` is omitted. */
  markdown?: string;
  /** Slack Block Kit payload. `text` remains the required fallback. */
  blocks?: SlackBlock[];
  /** Legacy Slack attachments, supported by incoming webhooks. */
  attachments?: SlackAttachment[];
  /**
   * Informational only for incoming webhooks — the webhook itself fixes the
   * destination channel. Used in the console fallback and echoed in the result.
   */
  channel?: string;
  /** Optional display-name override (honored by some webhook configurations). */
  username?: string;
}

export interface PostMessageResult {
  /** true if posted to Slack; false if it fell back to console (no webhook set). */
  delivered: boolean;
  channel?: string;
}

// --- Web API tasks (require SLACK_BOT_TOKEN) ---

export interface OpenThreadInput {
  /** Channel id (e.g. "C0123") or name the bot can post to. */
  channel: string;
  /** Root message text; the returned `ts` is the thread anchor. */
  text: string;
}

/** Reference to a posted message / thread anchor. */
export interface ThreadRef {
  channel: string;
  ts: string;
}

export interface UpdateMessageInput {
  channel: string;
  /** Timestamp of the message to edit. */
  ts: string;
  text: string;
  blocks?: SlackBlock[];
}

export interface AwaitReactionInput {
  channel: string;
  /** Timestamp of the message to watch for reactions. */
  ts: string;
  /** Emoji name (no colons) to wait for; any reaction resolves if omitted. */
  emoji?: string;
}

export interface ReactionResult {
  channel: string;
  ts: string;
  /** The emoji name that matched. */
  emoji: string;
  /** User ids who added the matching reaction. */
  users: string[];
}

export interface UploadFileInput {
  channel: string;
  filename: string;
  /** UTF-8 file content to upload as a snippet. */
  content: string;
  title?: string;
  /** Post the file into an existing thread. */
  threadTs?: string;
}

export interface UploadFileResult {
  fileId: string;
  permalink?: string;
}
