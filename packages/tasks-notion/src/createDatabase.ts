import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifyDatabase, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { CreateDatabaseInput, CreateDatabaseResult } from "./types.js";

/**
 * Raw implementation of notion.createDatabase. The `properties` schema is passed
 * through to Notion unchanged and must include exactly one `title` column.
 */
export async function createDatabaseImpl(
  ctx: TaskContext,
  input: CreateDatabaseInput,
  deps: NotionDeps = defaultDeps,
): Promise<CreateDatabaseResult> {
  const title = [{ type: "text", text: { content: input.title } }];
  const raw = await deps.notion.createDatabase(input.parentPageId, title, input.properties);
  return simplifyDatabase(raw);
}

/** Create a database under a page to bootstrap a tracker. */
export const createDatabase = task(
  { name: "notion.createDatabase", retry: NOTION_RETRY },
  createDatabaseImpl,
);
