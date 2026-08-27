import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_RETRY } from "./retry.js";
import type { DirectoryUserDTO, ListGroupUsersInput, Page } from "./types.js";
import { validatePageInput } from "./validate.js";

/**
 * Raw impl of workos.listGroupUsers. Resolves group membership only through the
 * dedicated group-users endpoint — the authoritative source, since the embedded
 * `DirectoryUser.groups` field is deprecated and never exposed.
 */
export async function listGroupUsersImpl(
  ctx: TaskContext,
  input: ListGroupUsersInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<Page<DirectoryUserDTO>> {
  validatePageInput(input);
  return deps.workos.listGroupUsers(input);
}

/** Read one page of a group's members. Read-only. */
export const listGroupUsers = task(
  { name: "workos.listGroupUsers", retry: WORKOS_RETRY },
  listGroupUsersImpl,
);
