// JSON-serializable DTOs for the llm.* tasks. Never expose vendor SDK objects
// across a task boundary — arguments and return values must round-trip as JSON.

/**
 * Token usage and estimated cost for one llm.* call. Optional everywhere:
 * gateways may not return usage, and cost is undefined for models missing
 * from the pricing table (see pricing.ts) — never guessed.
 */
export interface LlmUsage {
  /** Prompt tokens billed by the provider. */
  inputTokens?: number;
  /** Completion tokens billed by the provider (absent for embeddings). */
  outputTokens?: number;
  /** Estimated USD from the pricing table (LLM_PRICING overridable). Estimates, not invoices. */
  estimatedCostUsd?: number;
}

/** A single label the classifier may choose from. */
export interface LabelOption {
  /** Label name as it should appear in the result (e.g. "bug", "needs-triage"). */
  name: string;
  /** Optional description that helps the model choose accurately. */
  description?: string;
}

export interface ClassifyInput {
  /** Free text to classify (e.g. an issue title + body). */
  text: string;
  /** Candidate labels. The result is always a subset of these names. */
  labels: LabelOption[];
  /** Max labels to return. Default 3. */
  maxLabels?: number;
  /** Provider-prefixed model id override, e.g. "anthropic/claude-opus-4-8". */
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

export interface ClassifyResult {
  /** Chosen label names, guaranteed to be a subset of the input labels. */
  labels: string[];
  /** One-line rationale, when the model provides one. */
  reasoning?: string;
  /** The resolved model id that produced this result. */
  model: string;
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

export interface SummarizeInput {
  /** Text to summarize. */
  text: string;
  /** Optional steering, e.g. "focus on action items". */
  instructions?: string;
  /** Soft target length in words. Default 120. */
  maxWords?: number;
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

export interface SummarizeResult {
  summary: string;
  model: string;
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

export interface CompleteInput {
  prompt: string;
  system?: string;
  /**
   * Agent Skill sources (see LoadSkillInput.source) whose SKILL.md text is
   * injected verbatim BEFORE `system`, in list order. `system` comes after and
   * wins on conflict.
   */
  skills?: string[];
  maxTokens?: number;
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

export interface CompleteResult {
  text: string;
  model: string;
  /** "length" = output cut off by maxTokens; treat the text as truncated. */
  stopReason?: "end" | "length" | "refusal";
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

export interface EmbedInput {
  /** Texts to embed in one batch. */
  texts: string[];
  /** Provider-prefixed embeddings model, e.g. "openai/text-embedding-3-small". */
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

export interface EmbedResult {
  /** One vector per input text, in input order. */
  embeddings: number[][];
  model: string;
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

export interface ExtractInput {
  /** Free text to pull structured fields out of. */
  text: string;
  /**
   * A plain object describing the fields you want back — either example values
   * or a JSON-schema-ish shape. It is serialized into the prompt as the target
   * shape; the model is asked to return JSON matching it.
   */
  schema: Record<string, unknown>;
  /** Optional steering, e.g. "leave a field null if it isn't present". */
  instructions?: string;
  /** Response token budget. Default 1024; raise it for large extractions. */
  maxTokens?: number;
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

export interface ExtractResult<T = Record<string, unknown>> {
  /** The parsed JSON object the model returned, matching the requested schema. */
  data: T;
  model: string;
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

export interface ChatTurnInput {
  /** The running conversation. Roles alternate user/assistant. */
  messages: { role: "user" | "assistant"; content: string }[];
  /** Optional system prompt applied to the whole conversation. */
  system?: string;
  /** Agent Skill sources injected before `system` — see CompleteInput.skills. */
  skills?: string[];
  maxTokens?: number;
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

export interface LoadSkillInput {
  /**
   * Where the skill lives — always pin it:
   *   "github:owner/repo@<sha>[#path/to/SKILL.md]" (path defaults to SKILL.md)
   *   "https://..." (any URL serving the SKILL.md text)
   *   "file:<path>" (vendored in the workflow service repo; cwd-relative)
   *   "<bare-name>" (installed by `npx skills add`; resolved as
   *   <dir>/<name>/SKILL.md across SKILLS_PATH or .agents/skills →
   *   .claude/skills → skills/)
   */
  source: string;
  /** Cap on loaded characters (default 32k) so a runaway skill can't blow the prompt budget. */
  maxChars?: number;
}

export interface Skill {
  /** From the SKILL.md frontmatter; "" when absent. */
  name: string;
  /** From the SKILL.md frontmatter; "" when absent. */
  description: string;
  /** The verbatim SKILL.md text (frontmatter included), capped at maxChars. */
  text: string;
  /** The source string it was loaded from. */
  source: string;
}

export interface ChatTurnResult {
  text: string;
  model: string;
  /** "length" = output cut off by maxTokens; treat the text as truncated. */
  stopReason?: "end" | "length" | "refusal";
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

export interface RerankInput {
  /** The query documents are scored for relevance against. */
  query: string;
  /** Candidate documents, ranked by relevance to the query. */
  documents: string[];
  /** Return at most this many results. Default: all documents. */
  topN?: number;
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

/** A single ranked document, referenced by its index into the input array. */
export interface RankedDocument {
  /** Index into the input `documents` array. */
  index: number;
  /** Relevance score in [0, 1], higher is more relevant. */
  score: number;
}

export interface RerankResult {
  /** Documents ordered most- to least-relevant. */
  ranked: RankedDocument[];
  model: string;
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

export interface ModerateInput {
  /** Text to check against the policy categories. */
  text: string;
  /** Policy categories to check for. Defaults to a small built-in set. */
  categories?: string[];
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

export interface ModerateResult {
  /** True when the text matches at least one category. */
  flagged: boolean;
  /** The categories that matched (subset of the requested set). */
  categories: string[];
  /** Short rationale, when the model provides one. */
  reasoning?: string;
  model: string;
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

export interface TranslateInput {
  /** Text to translate. */
  text: string;
  /** Target language, e.g. "French", "es", "Japanese". */
  targetLang: string;
  /** Source language hint. Omit to let the model auto-detect. */
  sourceLang?: string;
  model?: string;
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
}

export interface TranslateResult {
  /** The translated text. */
  text: string;
  /** The target language echoed back. */
  targetLang: string;
  model: string;
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
}

/** Handle returned by llm.openCostLedger. */
export interface CostLedger {
  ledgerId: string;
}

export interface CostReportInput {
  /** The ledger id records were appended under. */
  ledger: string;
  /** Delete the ledger after reading (default false — the TTL cleans up otherwise). */
  close?: boolean;
}

/** Aggregated cost line: all calls of one task with one model. */
export interface CostReportLine {
  task: string;
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** Sum of the priced records; undefined when none priced. */
  estimatedCostUsd?: number;
}

export interface CostReportResult {
  lines: CostReportLine[];
  totals: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd?: number;
  };
}

/**
 * Schema-enforced extraction via provider tool use.
 *
 * `llm.extract` serializes a shape into the prompt and parses whatever comes
 * back, which is fine for advisory output but not for a value a workflow
 * branches on. Here the schema is the tool's `input_schema`, so the provider
 * constrains generation instead of the prompt asking nicely.
 */
export interface ExtractStrictInput {
  /** Free text to pull structured fields out of. */
  text: string;
  /**
   * A real JSON Schema, e.g. `{ type: "object", properties: {...}, required: [...] }`.
   * Unlike `llm.extract`'s `schema`, this is sent to the provider, not the prompt.
   */
  schema: Record<string, unknown>;
  /** Optional steering, e.g. "leave a field null when it is not stated". */
  instructions?: string;
  /** Response token budget. Default 1024. */
  maxTokens?: number;
  model?: string;
  ledger?: string;
  /** Tool name the model sees. Defaults to "emit". */
  toolName?: string;
}

export interface ExtractStrictResult<T = Record<string, unknown>> {
  /** The tool input the model produced. Conforms to `schema` by construction. */
  data: T;
  model: string;
  usage?: LlmUsage;
}
