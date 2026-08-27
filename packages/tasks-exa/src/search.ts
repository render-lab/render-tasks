import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_READ_RETRY } from "./retry.js";
import type { SearchInput, SearchResult } from "./types.js";

/** Raw implementation of exa.search — a thin typed delegation to the port. */
export async function searchImpl(
  ctx: TaskContext,
  input: SearchInput,
  deps: ExaDeps = defaultDeps,
): Promise<SearchResult> {
  return deps.exa.search(input);
}

/** Run a bounded Exa search and map hits into JSON documents. */
export const search = task(
  { name: "exa.search", retry: EXA_READ_RETRY },
  searchImpl,
);
