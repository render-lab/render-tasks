import { task } from "@renderinc/sdk/workflows";
import { extract } from "./html.js";
import type { ExtractInput, ExtractResult } from "./types.js";

/** Raw implementation of scrape.extract. Pure CPU work, so no retry policy. */
export async function extractImpl(input: ExtractInput): Promise<ExtractResult> {
  return extract(input.html, input.baseUrl);
}

/** scrape.extract — pull title, visible text, and links out of HTML. */
export const extractContent = task({ name: "scrape.extract" }, extractImpl);
