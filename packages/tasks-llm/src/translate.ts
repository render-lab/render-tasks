import { task } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { LLM_RETRY } from "./retry.js";
import type { TranslateInput, TranslateResult } from "./types.js";

/**
 * Raw implementation of llm.translate — translates text into the target
 * language. See classifyImpl for the export rationale.
 */
export async function translateImpl(
  input: TranslateInput,
  deps: LlmDeps = defaultDeps,
): Promise<TranslateResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;

  const system =
    "You are a professional translator. Translate the text faithfully, preserving " +
    "meaning, tone, and formatting. Output only the translation, with no preamble, " +
    "notes, or quotation marks.";

  const from = input.sourceLang ? `from ${input.sourceLang} ` : "";
  const prompt =
    `Translate the following text ${from}into ${input.targetLang}:\n` +
    `"""\n${input.text}\n"""`;

  const res = await deps.chat({
    model,
    system,
    messages: [{ role: "user", content: prompt }],
    maxTokens: Math.max(512, input.text.length),
  });

  return { text: res.text.trim(), targetLang: input.targetLang, model: res.model };
}

/** llm.translate — durable, retry-tuned translation. */
export const translate = task(
  { name: "llm.translate", retry: LLM_RETRY },
  translateImpl,
);
