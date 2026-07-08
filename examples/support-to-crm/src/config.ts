/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface SupportInput {
  /** Intercom conversation to summarize and sync. */
  conversationId?: string;
  /**
   * Email of the contact to upsert in HubSpot. Intercom exposes a contact *id*,
   * not an email, so the CRM key is supplied here (per-run or via env).
   */
  email?: string;
  /** Provider-prefixed model id override, e.g. "anthropic/claude-opus-4-8". */
  model?: string;
  /** Soft target length (words) for the summary. */
  maxWords?: number;
  /** Informational channel label echoed in the Slack alert. */
  slackChannel?: string;
}

export interface SupportConfig {
  conversationId: string;
  email: string;
  model?: string;
  maxWords: number;
  slackChannel: string;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 * `conversationId` and `email` are required — pass them per run, or set
 * SUPPORT_CONVERSATION_ID / SUPPORT_CONTACT_EMAIL (handy for a cron demo).
 */
export function loadConfig(
  input: SupportInput = {},
  env: NodeJS.ProcessEnv = process.env,
): SupportConfig {
  const conversationId = input.conversationId ?? env.SUPPORT_CONVERSATION_ID;
  if (!conversationId) {
    throw new Error(
      "No conversation configured. Set SUPPORT_CONVERSATION_ID or pass { conversationId } to support.run.",
    );
  }
  const email = input.email ?? env.SUPPORT_CONTACT_EMAIL;
  if (!email) {
    throw new Error(
      "No contact email configured. Set SUPPORT_CONTACT_EMAIL or pass { email } to support.run.",
    );
  }
  return {
    conversationId,
    email,
    model: input.model ?? env.LLM_MODEL,
    maxWords: input.maxWords ?? numberFromEnv(env.SUPPORT_MAX_WORDS, 120),
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#support",
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}
