// @render-lab/tasks-llm — durable, provider-agnostic LLM tasks.
//
// Importing this module registers llm.classify, llm.summarize, and llm.complete
// with the Workflows TaskRegistry as a side effect (each `task(...)` call runs at
// load). Each task also exports its raw `*Impl` so callers can wrap it, reuse the
// impl under a different name/retry policy, or unit-test it with an injected chat.

export * from "./types.js";
export {
  chat,
  resolveProvider,
  defaultDeps,
  DEFAULT_MODEL,
  type ChatFn,
  type ChatMessage,
  type ChatRequest,
  type ChatResult,
  type ChatProvider,
  type LlmDeps,
} from "./chat.js";
export { LLM_RETRY } from "./retry.js";
export { extractJson } from "./json.js";
export { classify, classifyImpl } from "./classify.js";
export { summarize, summarizeImpl } from "./summarize.js";
export { complete, completeImpl } from "./complete.js";
