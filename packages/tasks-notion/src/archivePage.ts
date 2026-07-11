import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { ArchivePageInput, ArchivePageResult } from "./types.js";

/** Raw implementation of notion.archivePage. */
export async function archivePageImpl(
  input: ArchivePageInput,
  deps: NotionDeps = defaultDeps,
): Promise<ArchivePageResult> {
  const raw = await deps.notion.archivePage(input.pageId);
  return { id: raw.id, archived: true };
}

/** notion.archivePage — move a page to the trash (archived). */
export const archivePage = task(
  { name: "notion.archivePage", retry: NOTION_RETRY },
  archivePageImpl,
);
