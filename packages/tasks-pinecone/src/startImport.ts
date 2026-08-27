import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_NO_RETRY } from "./retry.js";
import type { ImportDTO, StartImportInput } from "./types.js";

/**
 * Raw implementation of pinecone.startImport. Launches a bulk import and returns
 * its identity plus a pending status. Zero retries (PINECONE_NO_RETRY): a
 * retried start has no stable identity and could launch a second import, so a
 * caller resumes via awaitImport using the returned id.
 */
export async function startImportImpl(
  ctx: TaskContext,
  input: StartImportInput,
  deps: PineconeDeps = defaultDeps,
): Promise<ImportDTO> {
  return deps.pinecone.startImport(input);
}

/** Start a bulk import from object storage. */
export const startImport = task(
  { name: "pinecone.startImport", retry: PINECONE_NO_RETRY },
  startImportImpl,
);
