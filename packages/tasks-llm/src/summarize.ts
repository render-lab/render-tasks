import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import { LLM_RETRY } from "./retry.js";
import type { SummarizeInput, SummarizeResult } from "./types.js";

/** Raw implementation of llm.summarize. See classifyImpl for the export rationale. */
export async function summarizeImpl(
  ctx: TaskContext,
  input: SummarizeInput,
  deps: LlmDeps = defaultDeps,
): Promise<SummarizeResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);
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

  const usage = await finishUsage({
    task: "llm.summarize",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });
  return { summary: res.text.trim(), model: res.model, usage };
}

/** Summarize text with optional instructions and a target word count. */
export const summarize = task(
  { name: "llm.summarize", retry: LLM_RETRY },
  summarizeImpl,
);
