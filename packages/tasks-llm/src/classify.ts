import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import { extractJson } from "./json.js";
import { LLM_RETRY } from "./retry.js";
import type { ClassifyInput, ClassifyResult } from "./types.js";

/**
 * Raw implementation of llm.classify. Exported so callers can build their own
 * task around it (their name, their retry policy) or inject a fake chat in tests.
 */
export async function classifyImpl(
  ctx: TaskContext,
  input: ClassifyInput,
  deps: LlmDeps = defaultDeps,
): Promise<ClassifyResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);
  const maxLabels = input.maxLabels ?? 3;
  const allowed = new Set(input.labels.map((l) => l.name));

  const labelList = input.labels
    .map((l) => `- ${l.name}${l.description ? `: ${l.description}` : ""}`)
    .join("\n");

  const system =
    "You are a precise text classifier. Choose the labels that best apply from " +
    "the provided set, using only names from that set. Respond with a single JSON " +
    "object and nothing else.";

  const prompt =
    `Text to classify:\n"""\n${input.text}\n"""\n\n` +
    `Available labels:\n${labelList}\n\n` +
    `Choose up to ${maxLabels} labels that apply. Respond as JSON: ` +
    `{"labels": string[], "reasoning": string}. Use only label names from the ` +
    `list above. If none apply, return an empty array.`;

  const res = await deps.chat({
    model,
    system,
    messages: [{ role: "user", content: prompt }],
    maxTokens: 512,
  });

  const parsed = extractJson<{ labels?: unknown; reasoning?: unknown }>(res.text);
  const rawLabels = Array.isArray(parsed?.labels) ? parsed.labels : [];
  const labels = [
    ...new Set(
      rawLabels
        .filter((l): l is string => typeof l === "string")
        .filter((l) => allowed.has(l)), // drop any label the model invented
    ), // de-duplicate so a repeated label doesn't waste the maxLabels budget
  ].slice(0, maxLabels);
  const reasoning =
    typeof parsed?.reasoning === "string" ? parsed.reasoning : undefined;

  const usage = await finishUsage({
    task: "llm.classify",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });
  return { labels, reasoning, model: res.model, usage };
}

/** Classify text using the supplied labels. */
export const classify = task({ name: "llm.classify", retry: LLM_RETRY }, classifyImpl);
