import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, structured, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import { LLM_RETRY } from "./retry.js";
import type { ExtractStrictInput, ExtractStrictResult } from "./types.js";

/**
 * Raw implementation of llm.extractStrict.
 *
 * The schema goes to the provider as a forced tool's input schema, so the model
 * cannot return a shape that does not fit. Use this over llm.extract wherever a
 * workflow branches on the result: a malformed or invented field there changes a
 * decision rather than just degrading a summary.
 *
 * Validate the values themselves anyway. A schema constrains shape, not truth.
 */
export async function extractStrictImpl(
  ctx: TaskContext,
  input: ExtractStrictInput,
  deps: LlmDeps = defaultDeps,
): Promise<ExtractStrictResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);
  const emit = deps.structured ?? structured;

  const system =
    "You extract structured fields from text. Use only what the text states; " +
    "never invent a value. Call the provided tool exactly once." +
    (input.instructions ? `\n\n${input.instructions}` : "");

  const res = await emit({
    model,
    system,
    messages: [{ role: "user", content: input.text }],
    maxTokens: input.maxTokens ?? 1024,
    schema: input.schema,
    toolName: input.toolName ?? "emit",
  });

  const usage = await finishUsage({
    task: "llm.extractStrict",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });

  return { data: res.data, model: res.model, usage };
}

/** Extract fields using a JSON schema passed to the provider as a tool definition. */
export const extractStrict = task(
  { name: "llm.extractStrict", retry: LLM_RETRY },
  extractStrictImpl,
);
