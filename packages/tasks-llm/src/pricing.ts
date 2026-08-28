// Estimated list prices per million tokens, keyed by the provider-prefixed model
// string callers pass to the llm.* tasks (kept whole through gateways, so gateway
// calls to known models still price). These are ESTIMATES for observability —
// never invoices. Cached as of 2026-08-03; override or extend via LLM_PRICING.

export interface ModelPricing {
  inputUsdPerMTok: number;
  /** Absent for embeddings models (no output tokens). */
  outputUsdPerMTok?: number;
}

export const DEFAULT_PRICING: Record<string, ModelPricing> = {
  "anthropic/claude-fable-5": { inputUsdPerMTok: 10, outputUsdPerMTok: 50 },
  "anthropic/claude-opus-4-8": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "anthropic/claude-opus-4-7": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "anthropic/claude-opus-4-6": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "anthropic/claude-sonnet-5": { inputUsdPerMTok: 3, outputUsdPerMTok: 15 },
  "anthropic/claude-sonnet-4-6": { inputUsdPerMTok: 3, outputUsdPerMTok: 15 },
  "anthropic/claude-haiku-4-5": { inputUsdPerMTok: 1, outputUsdPerMTok: 5 },
  // Gemini, reached through its OpenAI-compatible endpoint.
  //
  // 3.1 Pro is tiered by context: these are the <=200k rates, and prompts over
  // 200k tokens cost $4 in / $18 out. The ledger cannot see the split, so a
  // long-context run under-reports. 3.7 Flash is uniform, but the $0.75/$3.75
  // shown here is promotional and doubles on 2027-01-01.
  "google/gemini-3.1-pro-preview": { inputUsdPerMTok: 2, outputUsdPerMTok: 12 },
  "google/gemini-3.7-flash": { inputUsdPerMTok: 0.75, outputUsdPerMTok: 3.75 },
  "openai/gpt-4o": { inputUsdPerMTok: 2.5, outputUsdPerMTok: 10 },
  "openai/gpt-4o-mini": { inputUsdPerMTok: 0.15, outputUsdPerMTok: 0.6 },
  "openai/text-embedding-3-small": { inputUsdPerMTok: 0.02 },
  "openai/text-embedding-3-large": { inputUsdPerMTok: 0.13 },
};

/**
 * The effective pricing table: DEFAULT_PRICING with the LLM_PRICING env JSON
 * merged over it (add or override models). Malformed JSON throws — silently
 * ignoring a user's pricing config is worse than failing loud.
 */
export function getPricing(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, ModelPricing> {
  const raw = env.LLM_PRICING;
  if (!raw) return DEFAULT_PRICING;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `LLM_PRICING is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(
      'LLM_PRICING must be a JSON object keyed by provider-prefixed model id, e.g. {"anthropic/claude-opus-4-8":{"inputUsdPerMTok":5,"outputUsdPerMTok":25}}',
    );
  }
  const overrides = parsed as Record<string, unknown>;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new Error(
        `LLM_PRICING entry "${key}" must be an object with a numeric inputUsdPerMTok ` +
          `(and optional numeric outputUsdPerMTok)`,
      );
    }
    const entry = value as Record<string, unknown>;
    if (typeof entry.inputUsdPerMTok !== "number" || !Number.isFinite(entry.inputUsdPerMTok)) {
      throw new Error(
        `LLM_PRICING entry "${key}" has an invalid inputUsdPerMTok: must be a finite number`,
      );
    }
    if (
      entry.outputUsdPerMTok !== undefined &&
      (typeof entry.outputUsdPerMTok !== "number" || !Number.isFinite(entry.outputUsdPerMTok))
    ) {
      throw new Error(
        `LLM_PRICING entry "${key}" has an invalid outputUsdPerMTok: must be a finite number`,
      );
    }
  }
  return { ...DEFAULT_PRICING, ...(overrides as Record<string, ModelPricing>) };
}

/**
 * Estimated USD for a call. Undefined when the model isn't in the table (never
 * guessed) or when no token counts are available.
 */
export function estimateCostUsd(
  model: string,
  usage: { inputTokens?: number; outputTokens?: number },
  env: NodeJS.ProcessEnv = process.env,
): number | undefined {
  const pricing = getPricing(env)[model];
  if (!pricing) return undefined;
  if (usage.inputTokens === undefined && usage.outputTokens === undefined) return undefined;
  const input = (usage.inputTokens ?? 0) * pricing.inputUsdPerMTok;
  const output = (usage.outputTokens ?? 0) * (pricing.outputUsdPerMTok ?? 0);
  return (input + output) / 1_000_000;
}
