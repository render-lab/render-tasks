import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { UpsertVectorsInput, UpsertVectorsResult } from "./types.js";

/**
 * Raw implementation of pinecone.upsertVectors. Validates the batch before the
 * port call: one to 1,000 vectors, unique nonempty IDs, nonempty and
 * dimension-consistent dense values, and (when present) matching sparse
 * index/value lengths. Deterministic — stable IDs overwrite the same records —
 * so replay under PINECONE_RETRY converges.
 */
export async function upsertVectorsImpl(
  ctx: TaskContext,
  input: UpsertVectorsInput,
  deps: PineconeDeps = defaultDeps,
): Promise<UpsertVectorsResult> {
  const { vectors } = input;
  if (vectors.length === 0) {
    throw new Error("pinecone.upsertVectors requires at least one vector.");
  }
  if (vectors.length > 1_000) {
    throw new Error(
      `pinecone.upsertVectors accepts at most 1,000 vectors per call; got ${vectors.length}. Split the batch.`,
    );
  }

  const seen = new Set<string>();
  let dimension: number | undefined;
  for (const v of vectors) {
    if (v.id.trim() === "") {
      throw new Error("pinecone.upsertVectors requires a nonempty id on every vector.");
    }
    if (seen.has(v.id)) {
      throw new Error(`pinecone.upsertVectors received duplicate vector id "${v.id}".`);
    }
    seen.add(v.id);

    if (v.values.length === 0) {
      throw new Error(`pinecone.upsertVectors vector "${v.id}" has empty values.`);
    }
    if (dimension === undefined) {
      dimension = v.values.length;
    } else if (v.values.length !== dimension) {
      throw new Error(
        `pinecone.upsertVectors vector "${v.id}" has dimension ${v.values.length}, expected ${dimension}.`,
      );
    }

    if (v.sparseValues && v.sparseValues.indices.length !== v.sparseValues.values.length) {
      throw new Error(
        `pinecone.upsertVectors vector "${v.id}" sparse indices/values length mismatch.`,
      );
    }
  }

  const upsertedCount = await deps.pinecone.upsertVectors(input);
  return { upsertedCount };
}

/** Upsert up to 1,000 vectors into a namespace. */
export const upsertVectors = task(
  { name: "pinecone.upsertVectors", retry: PINECONE_RETRY },
  upsertVectorsImpl,
);
