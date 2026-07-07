// JSON-serializable DTOs for the llm.* tasks. Never expose vendor SDK objects
// across a task boundary — arguments and return values must round-trip as JSON.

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
}

export interface ClassifyResult {
  /** Chosen label names, guaranteed to be a subset of the input labels. */
  labels: string[];
  /** One-line rationale, when the model provides one. */
  reasoning?: string;
  /** The resolved model id that produced this result. */
  model: string;
}

export interface SummarizeInput {
  /** Text to summarize. */
  text: string;
  /** Optional steering, e.g. "focus on action items". */
  instructions?: string;
  /** Soft target length in words. Default 120. */
  maxWords?: number;
  model?: string;
}

export interface SummarizeResult {
  summary: string;
  model: string;
}

export interface CompleteInput {
  prompt: string;
  system?: string;
  maxTokens?: number;
  model?: string;
}

export interface CompleteResult {
  text: string;
  model: string;
}
