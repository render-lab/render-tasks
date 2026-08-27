import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_RETRY } from "./retry.js";
import type { DirectoryDTO, ListDirectoriesInput, Page } from "./types.js";
import { validatePageInput } from "./validate.js";

/**
 * Raw impl of workos.listDirectories. Returns exactly one cursor page with its
 * `list_metadata`; it never auto-drains an unbounded list.
 */
export async function listDirectoriesImpl(
  ctx: TaskContext,
  input: ListDirectoriesInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<Page<DirectoryDTO>> {
  validatePageInput(input);
  return deps.workos.listDirectories(input);
}

/** Read one page of directories. Read-only, retryable. */
export const listDirectories = task(
  { name: "workos.listDirectories", retry: WORKOS_RETRY },
  listDirectoriesImpl,
);
