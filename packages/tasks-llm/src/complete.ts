import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
// skillCore registers no task, so this import keeps the subpath-isolation
// invariant: importing complete.js still registers only llm.complete.
import { composeSystemWithSkills } from "./skillCore.js";
import { LLM_RETRY } from "./retry.js";
import type { CompleteInput, CompleteResult } from "./types.js";

/** Raw implementation of llm.complete — a single free-form completion. */
export async function completeImpl(
  ctx: TaskContext,
  input: CompleteInput,
  deps: LlmDeps = defaultDeps,
): Promise<CompleteResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);
  const res = await deps.chat({
    model,
    system: await composeSystemWithSkills(ctx, input.skills, input.system, deps.skills),
    messages: [{ role: "user", content: input.prompt }],
    maxTokens: input.maxTokens ?? 1024,
  });
  const usage = await finishUsage({
    task: "llm.complete",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });
  return { text: res.text, model: res.model, stopReason: res.stopReason, usage };
}

/** Generate text from a prompt and optional instructions or skills. */
export const complete = task({ name: "llm.complete", retry: LLM_RETRY }, completeImpl);
