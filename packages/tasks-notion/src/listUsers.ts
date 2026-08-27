import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifyUser, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { ListUsersInput, UserDTO } from "./types.js";

/** Raw implementation of notion.listUsers. */
export async function listUsersImpl(
  ctx: TaskContext,
  input: ListUsersInput,
  deps: NotionDeps = defaultDeps,
): Promise<UserDTO[]> {
  const raw = await deps.notion.listUsers(input.limit ?? 100);
  return raw.map(simplifyUser);
}

/** List workspace users to resolve assignees. */
export const listUsers = task({ name: "notion.listUsers", retry: NOTION_RETRY }, listUsersImpl);
