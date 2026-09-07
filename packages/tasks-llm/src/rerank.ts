import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import { extractJson } from "./json.js";
import { LLM_RETRY } from "./retry.js";
import type { RankedDocument, RerankInput, RerankResult } from "./types.js";

/**
 * Raw implementation of llm.rerank — orders the given documents by relevance to
 * the query. The model returns a ranking as JSON; indices are clamped to the
 * valid range, duplicates dropped, and topN applied. See classifyImpl for the
 * export rationale.
 */
export async function rerankImpl(
  ctx: TaskContext,
  input: RerankInput,
  deps: LlmDeps = defaultDeps,
): Promise<RerankResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);
  const n = input.documents.length;
  const topN = input.topN ?? n;

  const docList = input.documents
    .map((doc, i) => `[${i}] ${doc}`)
    .join("\n");

  const system =
    "You are a relevance ranker. Given a query and a numbered list of documents, " +
    "rank the documents from most to least relevant to the query. Respond with a " +
    "single JSON object and nothing else.";

  const prompt =
    `Query:\n"""\n${input.query}\n"""\n\n` +
    `Documents (referenced by their index):\n${docList}\n\n` +
    `Rank the documents by relevance to the query, most relevant first. Respond ` +
    `as JSON: {"ranked": [{"index": number, "score": number}]}. "index" is the ` +
    `document's number above; "score" is a relevance score in [0, 1]. Include ` +
    `every document exactly once.`;

  const res = await deps.chat({
    model,
    system,
    messages: [{ role: "user", content: prompt }],
    maxTokens: 1024,
  });

  const parsed = extractJson<{ ranked?: unknown }>(res.text);
  const rawRanked = Array.isArray(parsed?.ranked) ? parsed.ranked : [];

  const seen = new Set<number>();
  const ranked: RankedDocument[] = [];
  for (const entry of rawRanked) {
    if (typeof entry !== "object" || entry === null) continue;
    const { index, score } = entry as { index?: unknown; score?: unknown };
    if (typeof index !== "number" || !Number.isInteger(index)) continue;
    if (index < 0 || index >= n) continue; // clamp to valid range
    if (seen.has(index)) continue; // one entry per document
    seen.add(index);
    const s = typeof score === "number" ? Math.min(1, Math.max(0, score)) : 0;
    ranked.push({ index, score: s });
  }

  const usage = await finishUsage({
    task: "llm.rerank",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });
  return { ranked: ranked.slice(0, topN), model: res.model, usage };
}

/** Rank supplied documents by their relevance to a query. */
export const rerank = task({ name: "llm.rerank", retry: LLM_RETRY }, rerankImpl);
