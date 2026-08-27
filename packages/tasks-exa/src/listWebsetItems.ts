import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_READ_RETRY } from "./retry.js";
import type { ListWebsetItemsInput, WebsetItemsPage } from "./types.js";

/**
 * Raw implementation of exa.listWebsetItems — a thin typed delegation. The port
 * preserves the opaque `nextCursor` and `hasMore` so callers page incrementally
 * without exceeding the byte budget.
 */
export async function listWebsetItemsImpl(
  ctx: TaskContext,
  input: ListWebsetItemsInput,
  deps: ExaDeps = defaultDeps,
): Promise<WebsetItemsPage> {
  return deps.exa.listWebsetItems(input);
}

/** Read one bounded page of a Webset's items. */
export const listWebsetItems = task(
  { name: "exa.listWebsetItems", retry: EXA_READ_RETRY },
  listWebsetItemsImpl,
);
