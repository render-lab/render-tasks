import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { NO_RETRY } from "./retry.js";
import { extract } from "./html.js";
import type { ExtractInput, ExtractResult } from "./types.js";

/** Raw implementation of scrape.extract. Pure CPU work, so no retry policy. */
export async function extractImpl(ctx: TaskContext, input: ExtractInput): Promise<ExtractResult> {
  return extract(input.html, input.baseUrl);
}

/** Pull title, visible text, and links out of HTML. */
export const extractContent = task({ name: "scrape.extract", retry: NO_RETRY }, extractImpl);
