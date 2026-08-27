import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { provisionIndexImpl } from "../src/provisionIndex.js";
import { upsertVectorsImpl } from "../src/upsertVectors.js";
import { searchImpl } from "../src/search.js";
import { fetchVectorsImpl } from "../src/fetchVectors.js";
import { deleteVectorsImpl } from "../src/deleteVectors.js";
import { deleteIndexImpl } from "../src/deleteIndex.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real PINECONE_API_KEY are set.
// It exercises the default SDK-backed port against a real serverless index.
describe.skipIf(!process.env.RUN_LIVE)("pinecone live", () => {
  const indexName = `render-tasks-live-${Date.now().toString(36)}`;
  const dimension = 8;
  const vector = (seed: number) =>
    Array.from({ length: dimension }, (_, i) => Math.sin(seed + i) / 2 + 0.5);

  it(
    "provisions, upserts, searches, fetches, and tears down an index",
    async () => {
      const index = await provisionIndexImpl(fakeCtx(), {
        name: indexName,
        dimension,
        metric: "cosine",
        cloud: "aws",
        region: "us-east-1",
      });
      expect(index.ready).toBe(true);

      const upserted = await upsertVectorsImpl(fakeCtx(), {
        indexName,
        namespace: "live",
        vectors: [
          { id: "a", values: vector(1), metadata: { label: "alpha" } },
          { id: "b", values: vector(2), metadata: { label: "beta" } },
        ],
      });
      expect(upserted.upsertedCount).toBe(2);

      const fetched = await fetchVectorsImpl(fakeCtx(), { indexName, namespace: "live", ids: ["a"] });
      expect(Object.keys(fetched.vectors)).toContain("a");

      const results = await searchImpl(fakeCtx(), {
        indexName,
        namespace: "live",
        vector: vector(1),
        topK: 2,
        includeMetadata: true,
      });
      expect(results.matches.length).toBeGreaterThan(0);

      await deleteVectorsImpl(fakeCtx(), { indexName, namespace: "live", deleteAll: true });
      await deleteIndexImpl(fakeCtx(), { name: indexName });
    },
    30 * 60 * 1_000,
  );
});
