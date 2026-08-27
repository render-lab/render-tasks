import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

export type ChatProvider = "anthropic" | "openai";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  /** Provider-prefixed model id: "anthropic/claude-opus-4-8" or "openai/gpt-4o". */
  model: string;
  system?: string;
  messages: ChatMessage[];
  maxTokens?: number;
}

/**
 * Why the model stopped, normalized across providers. "length" means the
 * output was cut off by maxTokens — callers doing full-document rewrites
 * should treat that text as truncated, not complete. Models with thinking
 * enabled (Sonnet 5 adaptive, Fable 5) spend thinking tokens from the same
 * maxTokens budget, so "length" can occur well below the visible text size.
 */
export type StopReason = "end" | "length" | "refusal";

export interface ChatResult {
  text: string;
  /** Resolved model id sent to the provider (prefix stripped for direct calls). */
  model: string;
  provider: ChatProvider;
  stopReason?: StopReason;
  usage?: { inputTokens?: number; outputTokens?: number };
}

/**
 * A request for schema-constrained output.
 *
 * Unlike a chat request, the schema is enforced by the provider's tool-use
 * machinery rather than described in the prompt, so the model cannot return a
 * shape that does not fit. That matters wherever a downstream decision branches
 * on the result.
 */
export interface StructuredRequest {
  model: string;
  system?: string;
  messages: ChatMessage[];
  maxTokens?: number;
  /** JSON Schema the output must satisfy. */
  schema: Record<string, unknown>;
  /** Tool name the model sees. Defaults to "emit". */
  toolName?: string;
  toolDescription?: string;
}

export interface StructuredResult {
  /** The tool input the model produced, conforming to the schema. */
  data: Record<string, unknown>;
  model: string;
  provider: ChatProvider;
  usage?: { inputTokens?: number; outputTokens?: number };
}

/** A pluggable structured-output function. Tests inject a fake. */
export type StructuredFn = (req: StructuredRequest) => Promise<StructuredResult>;

/** A pluggable chat function. Task impls depend on this; tests inject a fake. */
export type ChatFn = (req: ChatRequest) => Promise<ChatResult>;

// Type-only: erased at compile time, so importing chat.js still evaluates no
// skill code and subpath isolation holds.
import type { SkillDeps } from "./skillCore.js";
// Type-only: costLedger.ts does not import chat.ts, so no cycle.
import type { CostLedgerPort } from "./costLedger.js";

/** Injectable dependencies shared by every llm.* impl. */
export interface LlmDeps {
  chat: ChatFn;
  /**
   * Schema-constrained output via provider tool use. Optional: only
   * `llm.extractStrict` needs it, and it defaults to the real implementation, so
   * existing fakes stay valid.
   */
  structured?: StructuredFn;
  /** IO for resolving `skills` sources (complete/chatTurn); defaults to real fetch/fs. */
  skills?: SkillDeps;
  /** Cost-ledger port; when an input carries `ledger` and this is unset, a default is wired lazily from REDIS_URL. */
  costLedger?: CostLedgerPort;
}

/** Default model when a task doesn't specify one. Overridable via LLM_MODEL. */
export const DEFAULT_MODEL = "anthropic/claude-opus-4-8";

interface Resolved {
  provider: ChatProvider;
  /** Model id to send to the provider. Kept whole when routing via a gateway. */
  model: string;
  baseURL?: string;
}

/**
 * Decide which provider a model string targets. Agnosticism lives here, in the
 * task signature — the impls never name a vendor, so the provider can change
 * without breaking the `llm.*` task names.
 *
 * - `LLM_BASE_URL` set  -> route through the OpenAI-compatible client at that
 *   URL, passing the model string through unchanged (gateways such as OpenRouter
 *   and the LiteLLM proxy expect the "anthropic/claude-..." form).
 * - "anthropic/<model>" -> Anthropic SDK with "<model>".
 * - "openai/<model>"    -> OpenAI SDK with "<model>".
 */
export function resolveProvider(
  model: string,
  env: NodeJS.ProcessEnv = process.env,
): Resolved {
  const baseURL = env.LLM_BASE_URL;
  if (baseURL) return { provider: "openai", model, baseURL };

  const slash = model.indexOf("/");
  if (slash === -1) {
    throw new Error(
      `Model "${model}" is missing a provider prefix. Use "anthropic/${model}" or ` +
        `"openai/${model}", or set LLM_BASE_URL to route through an OpenAI-compatible gateway.`,
    );
  }
  const prefix = model.slice(0, slash);
  const rest = model.slice(slash + 1);
  if (prefix === "anthropic") return { provider: "anthropic", model: rest };
  if (prefix === "openai") return { provider: "openai", model: rest };
  throw new Error(
    `Unknown model provider "${prefix}" in "${model}". Supported prefixes: ` +
      `"anthropic/", "openai/". For other gateways set LLM_BASE_URL.`,
  );
}

export function normalizeAnthropicStop(reason: string | null): StopReason {
  if (reason === "max_tokens") return "length";
  if (reason === "refusal") return "refusal";
  return "end";
}

export function normalizeOpenAiStop(reason: string | null | undefined): StopReason {
  if (reason === "length") return "length";
  if (reason === "content_filter") return "refusal";
  return "end";
}

/**
 * Provider-agnostic chat over the official vendor SDKs.
 *
 * Vendor SDK retries are disabled (maxRetries: 0) on purpose: the durable
 * Workflows task retry is the single source of truth. A rate-limit (429) or 5xx
 * surfaces as a thrown error, the run fails, and the SDK re-runs it with the
 * task's own backoff policy — no double-retrying, and every attempt is a visible
 * run in the dashboard.
 */
export const chat: ChatFn = async (req) => {
  const { provider, model, baseURL } = resolveProvider(req.model);
  const maxTokens = req.maxTokens ?? 1024;

  if (provider === "anthropic") {
    const client = new Anthropic({ maxRetries: 0 });
    // Stream + finalMessage instead of a blocking create: the Anthropic SDK
    // rejects non-streaming requests whose max_tokens could push generation past
    // the ~10-minute ceiling ("streaming is required for operations that may
    // take longer than 10 minutes"), so large-budget calls (e.g. a full-document
    // rewrite, or a double-budget truncation retry) would fail outright.
    // finalMessage() returns the same assembled Message.
    const resp = await client.messages
      .stream({
        model,
        max_tokens: maxTokens,
        ...(req.system ? { system: req.system } : {}),
        messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
      })
      .finalMessage();
    const text = resp.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    return {
      text,
      model,
      provider,
      stopReason: normalizeAnthropicStop(resp.stop_reason),
      usage: {
        inputTokens: resp.usage.input_tokens,
        outputTokens: resp.usage.output_tokens,
      },
    };
  }

  // openai, plus any OpenAI-compatible gateway reached via LLM_BASE_URL
  const apiKey = process.env.LLM_API_KEY ?? process.env.OPENAI_API_KEY;
  const client = new OpenAI({
    maxRetries: 0,
    ...(baseURL ? { baseURL } : {}),
    ...(apiKey ? { apiKey } : {}),
  });
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
  if (req.system) messages.push({ role: "system", content: req.system });
  for (const m of req.messages) messages.push({ role: m.role, content: m.content });

  // Direct OpenAI: newer models (gpt-5 family, o-series) reject the legacy
  // `max_tokens` and require `max_completion_tokens`, which older chat models
  // also accept. Gateways (LLM_BASE_URL) still get `max_tokens` — that is the
  // parameter OpenAI-compatible proxies universally understand, and they
  // normalize it per upstream model themselves.
  // Stream + finalChatCompletion for the same reason as the Anthropic branch:
  // large-output non-streaming requests risk client/gateway HTTP timeouts. The
  // helper assembles the same ChatCompletion (content, finish_reason, usage).
  const resp = await client.chat.completions
    .stream({
      model,
      ...(baseURL ? { max_tokens: maxTokens } : { max_completion_tokens: maxTokens }),
      messages,
    })
    .finalChatCompletion();
  return {
    text: resp.choices[0]?.message?.content ?? "",
    model,
    provider,
    stopReason: normalizeOpenAiStop(resp.choices[0]?.finish_reason),
    usage: {
      inputTokens: resp.usage?.prompt_tokens,
      outputTokens: resp.usage?.completion_tokens,
    },
  };
};

/**
 * Schema-constrained output through provider tool use.
 *
 * Both providers are asked to call exactly one tool whose input schema is the
 * caller's, and the tool input is the result. `extractJson` parsing is not
 * involved: there is no prose to parse.
 */
export const structured: StructuredFn = async (req) => {
  const { provider, model, baseURL } = resolveProvider(req.model);
  const maxTokens = req.maxTokens ?? 1024;
  const toolName = req.toolName ?? "emit";
  const toolDescription =
    req.toolDescription ?? "Return the extracted fields. Call this tool exactly once.";

  if (provider === "anthropic") {
    const client = new Anthropic({ maxRetries: 0 });
    // Streaming for the same reason as `chat`: the SDK rejects non-streaming
    // requests whose budget could exceed the 10-minute ceiling.
    const resp = await client.messages
      .stream({
        model,
        max_tokens: maxTokens,
        ...(req.system ? { system: req.system } : {}),
        messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
        tools: [
          {
            name: toolName,
            description: toolDescription,
            input_schema: req.schema as Anthropic.Tool["input_schema"],
          },
        ],
        // Forcing the tool is what makes the shape guaranteed rather than likely.
        tool_choice: { type: "tool", name: toolName },
      })
      .finalMessage();
    const block = resp.content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
    );
    if (!block) {
      throw new Error(
        `llm: model returned no tool_use block for "${toolName}" (stop_reason: ${resp.stop_reason}).`,
      );
    }
    return {
      data: block.input as Record<string, unknown>,
      model,
      provider,
      usage: {
        inputTokens: resp.usage.input_tokens,
        outputTokens: resp.usage.output_tokens,
      },
    };
  }

  const apiKey = process.env.LLM_API_KEY ?? process.env.OPENAI_API_KEY;
  const client = new OpenAI({
    maxRetries: 0,
    ...(baseURL ? { baseURL } : {}),
    ...(apiKey ? { apiKey } : {}),
  });
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
  if (req.system) messages.push({ role: "system", content: req.system });
  for (const m of req.messages) messages.push({ role: m.role, content: m.content });

  const resp = await client.chat.completions
    .stream({
      model,
      ...(baseURL ? { max_tokens: maxTokens } : { max_completion_tokens: maxTokens }),
      messages,
      tools: [
        {
          type: "function",
          function: { name: toolName, description: toolDescription, parameters: req.schema },
        },
      ],
      tool_choice: { type: "function", function: { name: toolName } },
    })
    .finalChatCompletion();
  const raw = resp.choices[0]?.message?.tool_calls?.[0];
  const args = raw && "function" in raw ? raw.function.arguments : undefined;
  if (!args) {
    throw new Error(
      `llm: model returned no tool call for "${toolName}" (finish_reason: ${resp.choices[0]?.finish_reason}).`,
    );
  }
  return {
    data: JSON.parse(args) as Record<string, unknown>,
    model,
    provider,
    usage: {
      inputTokens: resp.usage?.prompt_tokens,
      outputTokens: resp.usage?.completion_tokens,
    },
  };
};

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: LlmDeps = { chat, structured };
