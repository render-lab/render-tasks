// @render-lab/tasks-llm — durable, provider-agnostic LLM tasks.
//
// Importing this module registers llm.classify, llm.summarize, llm.complete,
// llm.embed, llm.extract, llm.chat, llm.rerank, llm.moderate, llm.translate,
// llm.loadSkill, llm.openCostLedger, and llm.costReport with the Workflows
// TaskRegistry as a side effect (each `task(...)` call runs at load). Each
// task also exports its raw `*Impl` so callers can wrap it, reuse the impl
// under a different name/retry policy, or unit-test it with an injected chat.
// `withLedger` is a pure helper (no task() call) that curries a ledger id into
// the llm.* task inputs above.

export * from "./types.js";
export {
  chat,
  resolveProvider,
  normalizeAnthropicStop,
  normalizeOpenAiStop,
  defaultDeps,
  structured,
  DEFAULT_MODEL,
  type StopReason,
  type ChatFn,
  type ChatMessage,
  type ChatRequest,
  type ChatResult,
  type ChatProvider,
  type LlmDeps,
} from "./chat.js";
export {
  embedTexts,
  defaultEmbedDeps,
  DEFAULT_EMBED_MODEL,
  type EmbedFn,
  type EmbedRequest,
  type EmbedFnResult,
  type EmbedDeps,
} from "./embedding.js";
export { LLM_RETRY } from "./retry.js";
export {
  loadSkillImpl,
  skillPromptSection,
  composeSystemWithSkills,
  clearSkillCache,
  defaultSkillDeps,
  type SkillDeps,
} from "./skillCore.js";
export { loadSkill } from "./skill.js";
export { extractJson } from "./json.js";
export { classify, classifyImpl } from "./classify.js";
export { summarize, summarizeImpl } from "./summarize.js";
export { complete, completeImpl } from "./complete.js";
export { embed, embedImpl } from "./embed.js";
export { extract, extractImpl } from "./extract.js";
export { extractStrict, extractStrictImpl } from "./extractStrict.js";
export { chatTurn, chatTurnImpl } from "./chatTurn.js";
export { rerank, rerankImpl } from "./rerank.js";
export { moderate, moderateImpl, DEFAULT_MODERATION_CATEGORIES } from "./moderate.js";
export { translate, translateImpl } from "./translate.js";
export { openCostLedger, openCostLedgerImpl } from "./openCostLedger.js";
export { costReport, costReportImpl, type CostReportDeps } from "./costReport.js";
export { withLedger } from "./withLedger.js";
export {
  DEFAULT_LEDGER_TTL_SECONDS,
  defaultCostLedgerPort,
  finishUsage,
  ledgerKey,
  ledgerTtlSeconds,
  resetSharedLedgerPort,
  resolveLedgerPort,
  validateCostConfig,
  type CostLedgerPort,
  type CostRecord,
} from "./costLedger.js";
export {
  DEFAULT_PRICING,
  estimateCostUsd,
  getPricing,
  type ModelPricing,
} from "./pricing.js";
