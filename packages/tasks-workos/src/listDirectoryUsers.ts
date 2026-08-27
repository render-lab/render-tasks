import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_RETRY } from "./retry.js";
import type { DirectoryUserDTO, ListDirectoryUsersInput, Page } from "./types.js";
import { validatePageInput } from "./validate.js";

/**
 * Raw impl of workos.listDirectoryUsers. Returns one cursor page of directory
 * users (each with the deprecated `groups` field stripped); never auto-drains.
 */
export async function listDirectoryUsersImpl(
  ctx: TaskContext,
  input: ListDirectoryUsersInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<Page<DirectoryUserDTO>> {
  validatePageInput(input);
  return deps.workos.listDirectoryUsers(input);
}

/** Read one page of directory users. Read-only. */
export const listDirectoryUsers = task(
  { name: "workos.listDirectoryUsers", retry: WORKOS_RETRY },
  listDirectoryUsersImpl,
);
