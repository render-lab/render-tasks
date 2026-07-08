/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface ApprovalInput {
  /** Channel id (e.g. "C0123") or name the bot posts the request into. */
  channel?: string;
  /** The approval request text posted to open the thread. */
  text?: string;
  /** Emoji (no colons) a human reacts with to approve. Default white_check_mark. */
  emoji?: string;
}

export interface ApprovalConfig {
  channel: string;
  text: string;
  emoji: string;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * `channel` is required — the Web API needs an explicit destination (unlike the
 * incoming webhook, which fixes its own channel). Set SLACK_CHANNEL or pass it in.
 */
export function loadConfig(
  input: ApprovalInput = {},
  env: NodeJS.ProcessEnv = process.env,
): ApprovalConfig {
  const emoji = input.emoji ?? env.APPROVAL_EMOJI ?? "white_check_mark";
  const channel = input.channel ?? env.SLACK_CHANNEL;
  if (!channel) {
    throw new Error(
      "No channel configured. Set SLACK_CHANNEL or pass { channel } to approval.runApproval.",
    );
  }
  return {
    channel,
    text:
      input.text ??
      env.APPROVAL_TEXT ??
      `Approval requested. React with :${emoji}: to approve.`,
    emoji,
  };
}
