import { Ajv } from "ajv";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, structured, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import { LLM_RETRY } from "./retry.js";
import type { ExtractStrictInput, ExtractStrictResult } from "./types.js";

// A valid JSON exponent can overflow to Infinity in JS and serialize back as null.
// Check untyped and additional properties as well as schema-defined fields.
function hasNonfiniteNumber(value: unknown): boolean {
  if (typeof value === "number") return !Number.isFinite(value);
  return value !== null && typeof value === "object" &&
    Object.values(value).some(hasNonfiniteNumber);
}

/**
 * Raw implementation of llm.extractStrict.
 *
 * Ask the provider for a tool call, then validate the tool arguments locally.
 * Record billed usage even if the returned object violates the caller's schema.
 */
export async function extractStrictImpl(
  ctx: TaskContext,
  input: ExtractStrictInput,
  deps: LlmDeps = defaultDeps,
): Promise<ExtractStrictResult> {
  const dialect = input.schema.$schema;
  if (input.schema.$async || (dialect !== undefined && dialect !== "http://json-schema.org/draft-07/schema"
      && dialect !== "http://json-schema.org/draft-07/schema#")) {
    throw new Error("llm.extractStrict requires a synchronous Draft 7 schema");
  }
  // Compile per invocation so unrelated callers can reuse the same schema $id.
  const validator = new Ajv({ strict: false, strictNumbers: true, validateFormats: false, ownProperties: true });
  const validate = validator.compile(input.schema);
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

  if (!res.data || typeof res.data !== "object" || Array.isArray(res.data)
      || hasNonfiniteNumber(res.data) || !validate(res.data)) {
    throw new Error("llm.extractStrict: tool input does not match the requested object schema");
  }
  return { data: res.data, model: res.model, usage };
}

/** Extract fields using a JSON schema passed to the provider as a tool definition. */
export const extractStrict = task(
  { name: "llm.extractStrict", retry: LLM_RETRY },
  extractStrictImpl,
);
