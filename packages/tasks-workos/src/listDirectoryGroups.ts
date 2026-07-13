import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_RETRY } from "./retry.js";
import type {
  DirectoryGroupDTO,
  ListDirectoryGroupsInput,
  Page,
} from "./types.js";
import { validatePageInput } from "./validate.js";

/**
 * Raw impl of workos.listDirectoryGroups. Returns one cursor page of directory
 * groups with its `list_metadata`; never auto-drains.
 */
export async function listDirectoryGroupsImpl(
  input: ListDirectoryGroupsInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<Page<DirectoryGroupDTO>> {
  validatePageInput(input);
  return deps.workos.listDirectoryGroups(input);
}

/** workos.listDirectoryGroups — read one page of directory groups. Read-only. */
export const listDirectoryGroups = task(
  { name: "workos.listDirectoryGroups", retry: WORKOS_RETRY },
  listDirectoryGroupsImpl,
);
