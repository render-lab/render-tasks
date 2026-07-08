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
