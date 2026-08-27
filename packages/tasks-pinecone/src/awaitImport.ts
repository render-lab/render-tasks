import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_IMPORT_RETRY } from "./retry.js";
import type { AwaitImportInput, ImportDTO } from "./types.js";

/**
 * Raw implementation of pinecone.awaitImport. Poll-by-throwing with exhaustive
 * terminal-state handling: one `getImport` per durable attempt.
 * `Pending`/`InProgress` throw a progress error the fixed-interval retry re-runs;
 * `Failed` and `Cancelled` throw distinct terminal errors so a failure is never
 * retried as ordinary progress; `Completed` returns the final DTO. Status
 * handling is exhaustive.
 */
export async function awaitImportImpl(
  ctx: TaskContext,
  input: AwaitImportInput,
  deps: PineconeDeps = defaultDeps,
): Promise<ImportDTO> {
  const dto = await deps.pinecone.getImport(input.indexName, input.importId);
  switch (dto.status) {
    case "Completed":
      return dto;
    case "Pending":
    case "InProgress":
    case "Unknown":
      throw new Error(`Pinecone import ${input.importId} is still in progress (${dto.status}).`);
    case "Failed":
      throw new Error(
        `Pinecone import ${input.importId} entered terminal status Failed${dto.error ? `: ${dto.error}` : ""}.`,
      );
    case "Cancelled":
      throw new Error(`Pinecone import ${input.importId} entered terminal status Cancelled.`);
    default: {
      const exhaustive: never = dto.status;
      throw new Error(`Unknown Pinecone import status: ${exhaustive}`);
    }
  }
}

/** Block until a bulk import completes, or throw on failure. */
export const awaitImport = task(
  { name: "pinecone.awaitImport", retry: PINECONE_IMPORT_RETRY },
  awaitImportImpl,
);
