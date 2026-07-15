/**
 * Per-run overrides for ragGate.run. `query`, `queryVector`, and a stable
 * `runId` are required on every invocation; everything else falls back to the
 * environment, then to a documented default.
 */
export interface RagReleaseGateInput {
  query: string;
  queryVector: number[];
  runId: string;
  pineconeIndex?: string;
  pineconeNamespace?: string;
  topK?: number;
  model?: string;
  braintrustProjectId?: string;
  braintrustExperimentName?: string;
  langsmithDatasetId?: string;
  langsmithExperimentName?: string;
  minimumAnswerScore?: number;
  maximumErrorRate?: number;
}

/** Fully resolved config: every field the pipeline needs, no optionals left to guess. */
export interface RagReleaseGateConfig {
  query: string;
  queryVector: number[];
  runId: string;
  pineconeIndex: string;
  pineconeNamespace?: string;
  topK: number;
  model?: string;
  braintrustProjectId: string;
  braintrustExperimentName: string;
  langsmithDatasetId: string;
  langsmithExperimentName: string;
  minimumAnswerScore: number;
  maximumErrorRate: number;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * The three per-invocation inputs (`query`, `queryVector`, `runId`) must be
 * supplied by the caller: the query and its embedding change every run, and the
 * stable `runId` is what ties the same Braintrust and LangSmith rows together
 * across replays. The vendor coordinates (index, project, dataset, experiment
 * names) default from the package env contracts so the demo reads like the
 * `.env.example`. `topK` is clamped to Pinecone's 1..1,000 bound.
 */
export function loadConfig(
  input: RagReleaseGateInput,
  env: NodeJS.ProcessEnv = process.env,
): RagReleaseGateConfig {
  if (!input.query || input.query.trim().length === 0) {
    throw new Error(
      "No query provided. Pass { query } to ragGate.run.",
    );
  }
  if (!Array.isArray(input.queryVector) || input.queryVector.length === 0) {
    throw new Error(
      "No queryVector provided. Pass a nonempty { queryVector } embedding to ragGate.run.",
    );
  }
  if (!input.runId || input.runId.trim().length === 0) {
    throw new Error(
      "No runId provided. Pass a stable { runId } to ragGate.run so evaluation rows dedupe across replays.",
    );
  }

  const pineconeNamespace = input.pineconeNamespace ?? env.PINECONE_NAMESPACE;

  return {
    query: input.query,
    queryVector: input.queryVector,
    runId: input.runId,
    pineconeIndex: required(
      input.pineconeIndex ?? env.PINECONE_INDEX,
      "pineconeIndex",
      "PINECONE_INDEX",
    ),
    ...(pineconeNamespace !== undefined ? { pineconeNamespace } : {}),
    topK: clamp(input.topK ?? numberFromEnv(env.RAG_TOP_K, 5), 1, 1_000),
    // Coalesce empty to undefined so a blank LLM_MODEL falls through to
    // tasks-llm's DEFAULT_MODEL instead of a "" that fails provider resolution.
    model: input.model || env.LLM_MODEL || undefined,
    braintrustProjectId: required(
      input.braintrustProjectId ?? env.BRAINTRUST_PROJECT_ID,
      "braintrustProjectId",
      "BRAINTRUST_PROJECT_ID",
    ),
    braintrustExperimentName: required(
      input.braintrustExperimentName ?? env.BRAINTRUST_EXPERIMENT_NAME,
      "braintrustExperimentName",
      "BRAINTRUST_EXPERIMENT_NAME",
    ),
    langsmithDatasetId: required(
      input.langsmithDatasetId ?? env.LANGSMITH_DATASET_ID,
      "langsmithDatasetId",
      "LANGSMITH_DATASET_ID",
    ),
    langsmithExperimentName: required(
      input.langsmithExperimentName ?? env.LANGSMITH_EXPERIMENT_NAME,
      "langsmithExperimentName",
      "LANGSMITH_EXPERIMENT_NAME",
    ),
    minimumAnswerScore:
      input.minimumAnswerScore ?? numberFromEnv(env.RAG_MINIMUM_ANSWER_SCORE, 0.8),
    maximumErrorRate:
      input.maximumErrorRate ?? numberFromEnv(env.RAG_MAXIMUM_ERROR_RATE, 0.05),
  };
}

function required(
  value: string | undefined,
  field: string,
  envVar: string,
): string {
  if (!value || value.trim().length === 0) {
    throw new Error(
      `No ${field} configured. Set ${envVar} or pass { ${field} } to ragGate.run.`,
    );
  }
  return value;
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
