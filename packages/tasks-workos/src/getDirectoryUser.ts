import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_RETRY } from "./retry.js";
import type { DirectoryUserDTO, GetDirectoryUserInput } from "./types.js";

/**
 * Raw impl of workos.getDirectoryUser. The port strips the deprecated embedded
 * `groups` field, so it never crosses this boundary — membership is resolved
 * only through listGroupUsers.
 */
export async function getDirectoryUserImpl(
  ctx: TaskContext,
  input: GetDirectoryUserInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<DirectoryUserDTO> {
  return deps.workos.getDirectoryUser(input.directoryUserId);
}

/** Read a single directory user. Read-only, retryable. */
export const getDirectoryUser = task(
  { name: "workos.getDirectoryUser", retry: WORKOS_RETRY },
  getDirectoryUserImpl,
);
