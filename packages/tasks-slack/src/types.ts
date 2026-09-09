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
  /** Set false to suppress Slack's preview cards for links in the message. */
  unfurlLinks?: boolean;
  /** Set false to suppress Slack's inline images and video for media links. */
  unfurlMedia?: boolean;
}

export interface PostMessageResult {
  /** true if posted to Slack; false if it fell back to console (no webhook set). */
  delivered: boolean;
  channel?: string;
  /** Message timestamp — present only when posted via the Web API (a bot token is
   *  configured and a channel was given). Use it to drive slack.awaitReaction. */
  ts?: string;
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

export interface AwaitReplyInput {
  channel: string;
  /** Thread anchor ts (the parent message's `ts`) to watch for replies. */
  threadTs: string;
}

export interface ReplyResult {
  channel: string;
  threadTs: string;
  /** User id who posted the first reply. */
  user: string;
  text: string;
  /** Timestamp of the reply message. */
  ts: string;
}

export interface AddReactionInput {
  channel: string;
  /** Timestamp of the message to react to. */
  ts: string;
  /** Emoji name (no colons) to add, e.g. `white_check_mark`. */
  emoji: string;
}

export interface AddReactionResult {
  ok: true;
}

export interface ScheduleMessageInput {
  channel: string;
  text: string;
  /** Unix epoch seconds at which Slack should post the message. */
  postAt: number;
}

export interface ScheduleMessageResult {
  scheduledMessageId: string;
  channel: string;
  postAt: number;
}

export interface ListChannelHistoryInput {
  channel: string;
  /** Max messages to return (Slack default is 100 when omitted). */
  limit?: number;
}

/** A single channel message, as returned by `conversations.history`/`replies`. */
export interface ChannelMessage {
  ts: string;
  user: string;
  text: string;
}

export interface GetPermalinkInput {
  channel: string;
  /** Timestamp of the message to link to. */
  ts: string;
}

export interface PermalinkResult {
  permalink: string;
}
