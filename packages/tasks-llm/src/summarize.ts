import { task } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { LLM_RETRY } from "./retry.js";
import type { SummarizeInput, SummarizeResult } from "./types.js";

/** Raw implementation of llm.summarize. See classifyImpl for the export rationale. */
export async function summarizeImpl(
  input: SummarizeInput,
  deps: LlmDeps = defaultDeps,
): Promise<SummarizeResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const maxWords = input.maxWords ?? 120;

  const system =
    "You are a concise technical summarizer. Write plain, factual prose with no " +
    "preamble and no closing remarks.";

  const prompt =
    `${input.instructions ? `${input.instructions}\n\n` : ""}` +
    `Summarize the following in about ${maxWords} words or fewer:\n` +
    `"""\n${input.text}\n"""`;

  const res = await deps.chat({
    model,
    system,
    messages: [{ role: "user", content: prompt }],
    maxTokens: Math.max(256, Math.ceil(maxWords * 4)),
  });

  return { summary: res.text.trim(), model: res.model };
}

/** llm.summarize — durable, retry-tuned summarization. */
export const summarize = task(
  { name: "llm.summarize", retry: LLM_RETRY },
  summarizeImpl,
);
