import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import { extractJson } from "./json.js";
import { LLM_RETRY } from "./retry.js";
import type { ModerateInput, ModerateResult } from "./types.js";

/** Default policy categories checked when the caller doesn't supply their own. */
export const DEFAULT_MODERATION_CATEGORIES = [
  "hate",
  "harassment",
  "violence",
  "self-harm",
  "sexual",
  "spam",
];

/**
 * Raw implementation of llm.moderate — safety/policy classification via the
 * model. Returns which of the requested categories the text matches. See
 * classifyImpl for the export rationale.
 */
export async function moderateImpl(
  ctx: TaskContext,
  input: ModerateInput,
  deps: LlmDeps = defaultDeps,
): Promise<ModerateResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);
  const categories =
    input.categories && input.categories.length > 0
      ? input.categories
      : DEFAULT_MODERATION_CATEGORIES;
  const allowed = new Set(categories);

  const system =
    "You are a content-safety classifier. Decide which of the provided policy " +
    "categories the text violates, using only names from that set. Respond with a " +
    "single JSON object and nothing else.";

  const prompt =
    `Text to review:\n"""\n${input.text}\n"""\n\n` +
    `Policy categories:\n${categories.map((c) => `- ${c}`).join("\n")}\n\n` +
    `Respond as JSON: {"categories": string[], "reasoning": string}. List only ` +
    `the categories above that the text violates; use an empty array if none apply.`;

  const res = await deps.chat({
    model,
    system,
    messages: [{ role: "user", content: prompt }],
    maxTokens: 512,
  });

  const parsed = extractJson<{ categories?: unknown; reasoning?: unknown }>(res.text);
  const rawCategories = Array.isArray(parsed?.categories) ? parsed.categories : [];
  const matched = [
    ...new Set(
      rawCategories
        .filter((c): c is string => typeof c === "string")
        .filter((c) => allowed.has(c)), // drop any category the model invented
    ),
  ];
  const reasoning =
    typeof parsed?.reasoning === "string" ? parsed.reasoning : undefined;

  const usage = await finishUsage({
    task: "llm.moderate",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });
  return {
    flagged: matched.length > 0,
    categories: matched,
    reasoning,
    model: res.model,
    usage,
  };
}

/** Classify text against the requested moderation categories. */
export const moderate = task({ name: "llm.moderate", retry: LLM_RETRY }, moderateImpl);
