// JSON-serializable DTOs for the slack.* tasks.

export interface PostMessageInput {
  /** Message text. Incoming webhooks support Slack mrkdwn. */
  text: string;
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
