import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_READ_RETRY } from "./retry.js";
import type { ContentsResult, GetContentsInput } from "./types.js";

/** Raw implementation of exa.getContents — a thin typed delegation to the port. */
export async function getContentsImpl(
  ctx: TaskContext,
  input: GetContentsInput,
  deps: ExaDeps = defaultDeps,
): Promise<ContentsResult> {
  return deps.exa.getContents(input);
}

/** Fetch bounded page contents for a set of URLs. */
export const getContents = task(
  { name: "exa.getContents", retry: EXA_READ_RETRY },
  getContentsImpl,
);
