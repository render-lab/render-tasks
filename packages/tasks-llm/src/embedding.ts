import OpenAI from "openai";
import { resolveProvider } from "./chat.js";
import type { CostLedgerPort } from "./costLedger.js";

export interface EmbedRequest {
  /** Provider-prefixed model id, e.g. "openai/text-embedding-3-small". */
  model: string;
  texts: string[];
}

export interface EmbedFnResult {
  /** One vector per input text, in input order. */
  embeddings: number[][];
  /** Resolved model id sent to the provider (prefix stripped for direct calls). */
  model: string;
  usage?: { inputTokens?: number };
}

/** A pluggable embeddings function. The embed impl depends on this; tests inject a fake. */
export type EmbedFn = (req: EmbedRequest) => Promise<EmbedFnResult>;

/** Injectable dependencies for llm.embed. Separate from LlmDeps: embeddings are not chat-shaped. */
export interface EmbedDeps {
  embed: EmbedFn;
  /** Cost-ledger port; when an input carries `ledger` and this is unset, a default is wired lazily from REDIS_URL. */
  costLedger?: CostLedgerPort;
}

/** Default embeddings model when a task doesn't specify one. Overridable via LLM_EMBED_MODEL. */
export const DEFAULT_EMBED_MODEL = "openai/text-embedding-3-small";

/**
 * Provider-agnostic embeddings over the OpenAI SDK (plus any OpenAI-compatible
 * gateway via LLM_BASE_URL). Anthropic has no native embeddings endpoint, so
 * "anthropic/..." models throw — route through a gateway for other vendors.
 * Vendor SDK retries are disabled; the durable task retry is the single source
 * of truth (see chat.ts).
 */
export const embedTexts: EmbedFn = async (req) => {
  const { provider, model, baseURL } = resolveProvider(req.model);
  if (provider === "anthropic") {
    throw new Error(
      `Model "${req.model}" cannot embed: Anthropic has no embeddings endpoint. ` +
        `Use an "openai/..." model or set LLM_BASE_URL to route through a gateway.`,
    );
  }

  const apiKey = process.env.LLM_API_KEY ?? process.env.OPENAI_API_KEY;
  const client = new OpenAI({
    maxRetries: 0,
    ...(baseURL ? { baseURL } : {}),
    ...(apiKey ? { apiKey } : {}),
  });
  const resp = await client.embeddings.create({ model, input: req.texts });
  // The API returns one entry per input with an index; sort defensively so the
  // output order always matches the input order.
  const embeddings = [...resp.data]
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);
  return {
    embeddings,
    model,
    usage: { inputTokens: resp.usage?.prompt_tokens },
  };
};

/** Default deps used by the wrapped embed task in production. */
export const defaultEmbedDeps: EmbedDeps = { embed: embedTexts };
