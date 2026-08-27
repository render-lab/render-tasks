import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type {
  LogExperimentRunsInput,
  LogExperimentRunsResult,
} from "./types.js";

/**
 * Raw implementation of langsmith.logExperimentRuns. Each run carries a stable
 * caller-provided run id and trace id, so the batch-ingest replay under
 * LANGSMITH_RETRY overwrites the same runs rather than duplicating them. Rejects
 * a missing/blank id or trace id, a duplicate id, or a run whose end precedes its
 * start. Bounded to 1..1000 runs per call.
 */
export async function logExperimentRunsImpl(
  ctx: TaskContext,
  input: LogExperimentRunsInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<LogExperimentRunsResult> {
  if (input.runs.length < 1 || input.runs.length > 1000) {
    throw new Error(
      "langsmith.logExperimentRuns accepts 1 to 1000 runs per call.",
    );
  }
  const seen = new Set<string>();
  for (const run of input.runs) {
    if (typeof run.id !== "string" || run.id.trim().length === 0) {
      throw new Error(
        "langsmith.logExperimentRuns requires a stable non-blank id on every run.",
      );
    }
    if (typeof run.traceId !== "string" || run.traceId.trim().length === 0) {
      throw new Error(
        "langsmith.logExperimentRuns requires a stable non-blank traceId on every run.",
      );
    }
    if (seen.has(run.id)) {
      throw new Error(
        `langsmith.logExperimentRuns received a duplicate run id "${run.id}".`,
      );
    }
    seen.add(run.id);
    if (Date.parse(run.endTime) < Date.parse(run.startTime)) {
      throw new Error(
        `langsmith.logExperimentRuns run "${run.id}" has endTime before startTime.`,
      );
    }
  }
  const runIds = await deps.langsmith.logExperimentRuns(input);
  return { runIds };
}

/** Batch-log experiment runs by stable id. */
export const logExperimentRuns = task(
  { name: "langsmith.logExperimentRuns", retry: LANGSMITH_RETRY },
  logExperimentRunsImpl,
);
