import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import { LLM_RETRY } from "./retry.js";
import type { TranslateInput, TranslateResult } from "./types.js";

/**
 * Raw implementation of llm.translate — translates text into the target
 * language. See classifyImpl for the export rationale.
 */
export async function translateImpl(
  ctx: TaskContext,
  input: TranslateInput,
  deps: LlmDeps = defaultDeps,
): Promise<TranslateResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);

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

  const usage = await finishUsage({
    task: "llm.translate",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });
  return { text: res.text.trim(), targetLang: input.targetLang, model: res.model, usage };
}

/** Translate text into the requested language. */
export const translate = task(
  { name: "llm.translate", retry: LLM_RETRY },
  translateImpl,
);
