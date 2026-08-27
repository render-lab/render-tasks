import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { runRagReleaseGateImpl } from "../src/pipeline.js";

// Opt-in only: hits Pinecone, the configured LLM, Braintrust, and LangSmith with
// real credentials and bills against them. Never runs without RUN_LIVE=1 and
// explicit approval, and never gates `pnpm -r test`.
//
// It also expects explicit live coordinates. RAG_LIVE_QUERY_VECTOR is a JSON
// array of numbers matching the target index dimension; the vendor IDs come from
// the standard package env vars (PINECONE_INDEX, BRAINTRUST_PROJECT_ID, ...). A
// missing variable fails with a clear message instead of a vendor 4xx.
describe.skipIf(!process.env.RUN_LIVE)("rag-release-gate live", () => {
  it(
    "runs one bounded gate against configured vendors",
    async () => {
      const query = requireEnv("RAG_LIVE_QUERY", "a live evaluation query");
      const queryVector = parseVector(
        requireEnv(
          "RAG_LIVE_QUERY_VECTOR",
          "a JSON array embedding matching the index dimension",
        ),
      );
      const runId = requireEnv(
        "RAG_LIVE_RUN_ID",
        "a stable run identifier for dedupe across replays",
      );

      const result = await runRagReleaseGateImpl(fakeCtx(), {
        query,
        queryVector,
        runId,
        topK: 3,
      });

      expect(result.released).toBe(true);
      expect(result.runId).toBe(runId);
      expect(result.answer.length).toBeGreaterThan(0);
      expect(result.sourceIds.length).toBeGreaterThan(0);
      expect(result.braintrustExperimentId.length).toBeGreaterThan(0);
      expect(result.langsmithExperimentId.length).toBeGreaterThan(0);
    },
    120_000,
  );
});

function requireEnv(name: string, purpose: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(
      `Missing ${name}. Set ${name} (${purpose}) plus the Pinecone, LLM, Braintrust, and LangSmith package env vars to run the live rag-release-gate test.`,
    );
  }
  return value;
}

function parseVector(raw: string): number[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      "RAG_LIVE_QUERY_VECTOR must be a JSON array of numbers, e.g. [0.1,0.2,0.3].",
    );
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length === 0 ||
    !parsed.every((n) => typeof n === "number")
  ) {
    throw new Error(
      "RAG_LIVE_QUERY_VECTOR must be a nonempty JSON array of numbers.",
    );
  }
  return parsed as number[];
}
