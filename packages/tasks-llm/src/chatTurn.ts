import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { DEFAULT_MODEL, defaultDeps, type LlmDeps } from "./chat.js";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
// skillCore registers no task — subpath isolation holds (see complete.ts).
import { composeSystemWithSkills } from "./skillCore.js";
import { LLM_RETRY } from "./retry.js";
import type { ChatTurnInput, ChatTurnResult } from "./types.js";

/**
 * Raw implementation of llm.chat — a multi-turn passthrough. Sends the running
 * conversation straight through to the chat adapter and returns the next turn.
 * See classifyImpl for the export rationale.
 */
export async function chatTurnImpl(
  ctx: TaskContext,
  input: ChatTurnInput,
  deps: LlmDeps = defaultDeps,
): Promise<ChatTurnResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);
  const res = await deps.chat({
    model,
    system: await composeSystemWithSkills(ctx, input.skills, input.system, deps.skills),
    messages: input.messages,
    maxTokens: input.maxTokens ?? 1024,
  });
  const usage = await finishUsage({
    task: "llm.chat",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });
  return { text: res.text, model: res.model, stopReason: res.stopReason, usage };
}

/** Generate the next response in a conversation. */
export const chatTurn = task({ name: "llm.chat", retry: LLM_RETRY }, chatTurnImpl);
