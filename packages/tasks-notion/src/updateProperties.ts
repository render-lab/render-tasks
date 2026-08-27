import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { buildProperty, defaultDeps, simplifyPage, type NotionDeps } from "./client.js";
import { NOTION_RETRY } from "./retry.js";
import type { PageDTO, UpdatePropertiesInput } from "./types.js";

/**
 * Raw implementation of notion.updateProperties. Sets row fields without touching
 * the page body — the same best-effort JS-type -> Notion mapping as upsertPage.
 */
export async function updatePropertiesImpl(
  ctx: TaskContext,
  input: UpdatePropertiesInput,
  deps: NotionDeps = defaultDeps,
): Promise<PageDTO> {
  const payload: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(input.properties)) {
    const built = buildProperty(value);
    if (built !== null) payload[name] = built;
  }
  const raw = await deps.notion.updatePage(input.pageId, payload);
  return simplifyPage(raw);
}

/** Update a page's row fields, leaving its body untouched. */
export const updateProperties = task(
  { name: "notion.updateProperties", retry: NOTION_RETRY },
  updatePropertiesImpl,
);
