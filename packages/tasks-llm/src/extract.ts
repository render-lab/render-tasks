import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import { extractJson } from "./json.js";
import { LLM_RETRY } from "./retry.js";
import type { ExtractInput, ExtractResult } from "./types.js";

/**
 * Raw implementation of llm.extract — structured extraction. Serializes the
 * requested schema into the prompt, asks for JSON only, and parses the reply.
 * See classifyImpl for the export rationale.
 */
export async function extractImpl(
  ctx: TaskContext,
  input: ExtractInput,
  deps: LlmDeps = defaultDeps,
): Promise<ExtractResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);

  const shape = JSON.stringify(input.schema, null, 2);

  const system =
    "You are a precise information extractor. Read the source text and return a " +
    "single JSON object matching the requested shape, and nothing else. Do not add " +
    "commentary, code fences, or fields outside the shape.";

  const prompt =
    `${input.instructions ? `${input.instructions}\n\n` : ""}` +
    `Source text:\n"""\n${input.text}\n"""\n\n` +
    `Extract the fields described by this shape and return JSON matching it ` +
    `(same keys). Use null when a value isn't present.\n${shape}`;

  const res = await deps.chat({
    model,
    system,
    messages: [{ role: "user", content: prompt }],
    maxTokens: input.maxTokens ?? 1024,
  });

  // Append the ledger record before validating the reply: every attempt that
  // reaches the provider spends tokens, including one whose reply fails to
  // parse, so the ledger must record it before we throw on a bad parse.
  const usage = await finishUsage({
    task: "llm.extract",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });

  const data = extractJson<Record<string, unknown>>(res.text);
  if (data === null || typeof data !== "object") {
    throw new Error(
      `llm.extract: model did not return parseable JSON. Response: ${res.text.slice(0, 200)}`,
    );
  }

  return { data, model: res.model, usage };
}

/** Extract fields from text using a requested shape in the prompt. */
export const extract = task({ name: "llm.extract", retry: LLM_RETRY }, extractImpl);
