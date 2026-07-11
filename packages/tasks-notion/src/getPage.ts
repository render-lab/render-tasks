import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, simplifyPage, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { GetPageInput, PageDTO } from "./types.js";

/** Raw implementation of notion.getPage. */
export async function getPageImpl(
  input: GetPageInput,
  deps: NotionDeps = defaultDeps,
): Promise<PageDTO> {
  const raw = await deps.notion.retrievePage(input.pageId);
  return simplifyPage(raw);
}

/** notion.getPage — retrieve one page, flattened to a DTO. */
export const getPage = task({ name: "notion.getPage", retry: NOTION_RETRY }, getPageImpl);
