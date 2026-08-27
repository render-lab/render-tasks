import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { search } from "@render-lab/tasks-pinecone";
import { complete } from "@render-lab/tasks-llm";
import {
  ensureExperiment as braintrustEnsureExperiment,
  logExperimentResults as braintrustLogExperimentResults,
  gateExperiment as braintrustGateExperiment,
} from "@render-lab/tasks-braintrust";
import {
  ensureExperiment as langsmithEnsureExperiment,
  logExperimentRuns as langsmithLogExperimentRuns,
  closeExperiment as langsmithCloseExperiment,
  gateExperiment as langsmithGateExperiment,
} from "@render-lab/tasks-langsmith";
import type { SearchInput, SearchResult } from "@render-lab/tasks-pinecone";
import type { CompleteInput, CompleteResult } from "@render-lab/tasks-llm";
import type {
  EnsureExperimentInput as BraintrustEnsureExperimentInput,
  ExperimentDTO as BraintrustExperimentDTO,
  LogExperimentResultsInput,
  LogExperimentResultsResult,
  GateExperimentInput as BraintrustGateExperimentInput,
  GateExperimentResult as BraintrustGateExperimentResult,
} from "@render-lab/tasks-braintrust";
import type {
  EnsureExperimentInput as LangSmithEnsureExperimentInput,
  ExperimentDTO as LangSmithExperimentDTO,
  LogExperimentRunsInput,
  LogExperimentRunsResult,
  CloseExperimentInput,
  CloseExperimentResult,
  GateExperimentInput as LangSmithGateExperimentInput,
  GateExperimentResult as LangSmithGateExperimentResult,
} from "@render-lab/tasks-langsmith";
import { loadConfig, type RagReleaseGateInput } from "./config.js";

/** The feedback/score key both gates hold the generated answer to. */
export const ANSWER_SCORE_KEY = "answer_correctness";

export interface RagReleaseGateResult {
  runId: string;
  answer: string;
  sourceIds: string[];
  braintrustExperimentId: string;
  langsmithExperimentId: string;
  released: true;
}

/**
 * The seam that keeps orchestration hermetically testable. Every package task
 * this workflow composes is reached through one injected method: Tier 1 tests
 * pass fakes; production passes `defaultOperations`, which delegates to each
 * package's wrapped durable task (so each vendor call is its own observable run
 * with that package's retry policy).
 */
export interface RagReleaseGateOperations {
  search(input: SearchInput): Promise<SearchResult>;
  complete(input: CompleteInput): Promise<CompleteResult>;
  braintrustEnsureExperiment(
    input: BraintrustEnsureExperimentInput,
  ): Promise<BraintrustExperimentDTO>;
  braintrustLogResults(
    input: LogExperimentResultsInput,
  ): Promise<LogExperimentResultsResult>;
  braintrustGate(
    input: BraintrustGateExperimentInput,
  ): Promise<BraintrustGateExperimentResult>;
  langsmithEnsureExperiment(
    input: LangSmithEnsureExperimentInput,
  ): Promise<LangSmithExperimentDTO>;
  langsmithLogRuns(
    input: LogExperimentRunsInput,
  ): Promise<LogExperimentRunsResult>;
  langsmithCloseExperiment(
    input: CloseExperimentInput,
  ): Promise<CloseExperimentResult>;
  langsmithGate(
    input: LangSmithGateExperimentInput,
  ): Promise<LangSmithGateExperimentResult>;
}

// A factory, not a constant: dispatching a wrapped task needs the calling task's context.
const defaultOperations = (ctx: TaskContext): RagReleaseGateOperations => ({
  search: async (input) => ctx.run(search, input),
  complete: async (input) => ctx.run(complete, input),
  braintrustEnsureExperiment: async (input) => ctx.run(braintrustEnsureExperiment, input),
  braintrustLogResults: async (input) => ctx.run(braintrustLogExperimentResults, input),
  braintrustGate: async (input) => ctx.run(braintrustGateExperiment, input),
  langsmithEnsureExperiment: async (input) => ctx.run(langsmithEnsureExperiment, input),
  langsmithLogRuns: async (input) => ctx.run(langsmithLogExperimentRuns, input),
  langsmithCloseExperiment: async (input) => ctx.run(langsmithCloseExperiment, input),
  langsmithGate: async (input) => ctx.run(langsmithGateExperiment, input),
});

/**
 * ragGate.run — the demo workflow. Composes four packages into one durable
 * RAG release gate:
 *
 *   1. pinecone.search              retrieve top-K context vectors for the query
 *   2. llm.complete                 generate one answer grounded in that context
 *   3. braintrust.ensureExperiment  find-or-create the Braintrust experiment
 *      + braintrust.logExperimentResults   log the answer under the stable runId
 *   4. langsmith.ensureExperiment   find-or-create the LangSmith experiment
 *      + langsmith.logExperimentRuns        log the answer under the stable runId
 *        (trace ID == runId) and langsmith.closeExperiment before stats/gating
 *   5. braintrust.gateExperiment + langsmith.gateExperiment
 *      enforce the answer-score minimum and error-rate maximum on BOTH vendors
 *   6. return released: true only when both gates pass
 *
 * The gates throw `Release gate failed:` on any unmet threshold; this pipeline
 * never catches that, so an unmet gate rejects ragGate.run before it can return
 * `released: true`.
 */
export async function runRagReleaseGateImpl(
  ctx: TaskContext,
  input: RagReleaseGateInput,
  operations: RagReleaseGateOperations = defaultOperations(ctx),
): Promise<RagReleaseGateResult> {
  const config = loadConfig(input);
  const startTime = new Date().toISOString();

  // 1) Retrieve context vectors for the query embedding.
  const retrieval = await operations.search({
    indexName: config.pineconeIndex,
    ...(config.pineconeNamespace !== undefined
      ? { namespace: config.pineconeNamespace }
      : {}),
    vector: config.queryVector,
    topK: config.topK,
    includeMetadata: true,
  });

  // Build context only from string metadata.text snippets, keeping each source's
  // ID so both the prompt and the evaluation rows can trace the answer back.
  const sources = retrieval.matches
    .map((match) => ({
      id: match.id,
      text:
        typeof match.metadata?.text === "string" ? match.metadata.text : null,
    }))
    .filter((source): source is { id: string; text: string } =>
      source.text !== null,
    );
  if (sources.length === 0) {
    throw new Error(
      `Pinecone returned no usable context (no string metadata.text) for "${config.query}".`,
    );
  }
  const sourceIds = sources.map((source) => source.id);

  // 2) Generate one answer grounded in the retrieved snippets.
  const contextBlock = sources
    .map((source, i) => `[${i + 1}] (${source.id})\n${source.text}`)
    .join("\n\n");
  const prompt = [
    `Answer the question using only the context below. Cite sources by their [n] tag.`,
    "",
    `Question: ${config.query}`,
    "",
    "Context:",
    contextBlock,
  ].join("\n");
  const generation = await operations.complete({
    prompt,
    system:
      "You are a retrieval-augmented assistant. Ground every claim in the provided context.",
    model: config.model,
  });
  const answer = generation.text.trim();
  const endTime = new Date().toISOString();

  // 3) Log the answer to Braintrust under the stable runId, then gate.
  const braintrustExperiment = await operations.braintrustEnsureExperiment({
    projectId: config.braintrustProjectId,
    name: config.braintrustExperimentName,
  });
  await operations.braintrustLogResults({
    experimentId: braintrustExperiment.id,
    rows: [
      {
        id: config.runId,
        input: config.query,
        output: answer,
        metadata: { sourceIds },
      },
    ],
  });

  // 4) Log the answer to LangSmith under the same runId (trace ID == runId).
  const langsmithExperiment = await operations.langsmithEnsureExperiment({
    name: config.langsmithExperimentName,
    referenceDatasetId: config.langsmithDatasetId,
  });
  await operations.langsmithLogRuns({
    experimentId: langsmithExperiment.id,
    runs: [
      {
        id: config.runId,
        traceId: config.runId,
        name: "rag-answer",
        runType: "chain",
        inputs: { query: config.query },
        outputs: { answer },
        startTime,
        endTime,
        metadata: { sourceIds },
      },
    ],
  });
  // Close the LangSmith experiment before deriving stats and gating on them.
  await operations.langsmithCloseExperiment({
    experimentId: langsmithExperiment.id,
    endTime,
  });

  // 5) Enforce the SAME answer-score minimum and error-rate maximum on both
  //    vendors. Either gate throws `Release gate failed:` on an unmet threshold;
  //    we deliberately do not catch it, so the whole workflow rejects.
  const thresholds = {
    minimumScores: { [ANSWER_SCORE_KEY]: config.minimumAnswerScore },
    maximumErrorRate: config.maximumErrorRate,
  };
  await operations.braintrustGate({
    experimentId: braintrustExperiment.id,
    thresholds,
  });
  await operations.langsmithGate({
    experimentId: langsmithExperiment.id,
    thresholds,
  });

  // 6) Both gates passed — the release is cleared.
  return {
    runId: config.runId,
    answer,
    sourceIds,
    braintrustExperimentId: braintrustExperiment.id,
    langsmithExperimentId: langsmithExperiment.id,
    released: true,
  };
}

/**
 * ragGate.run — wrapped durable task. Importing this module registers it (and,
 * transitively, every Pinecone, LLM, Braintrust, and LangSmith task it composes)
 * into the shared TaskRegistry.
 */
export const run = task(
  { name: "ragGate.run" },
  (ctx: TaskContext, input: RagReleaseGateInput) => runRagReleaseGateImpl(ctx, input),
);
