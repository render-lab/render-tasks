import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { fetchUrlImpl } from "./fetchCore.js";
import { extractTitle, htmlToMarkdown } from "./html.js";
import { defaultDeps, type ScrapeDeps } from "./client.js";
import { SCRAPE_RETRY } from "./retry.js";
import type { FetchInput, ToMarkdownResult } from "./types.js";

/**
 * Raw implementation of scrape.toMarkdown. Fetches the page (reusing scrape.fetch's
 * retry-on-429/5xx semantics) and converts its main text to clean markdown.
 */
export async function toMarkdownImpl(
  ctx: TaskContext,
  input: FetchInput,
  deps: ScrapeDeps = defaultDeps,
): Promise<ToMarkdownResult> {
  const res = await fetchUrlImpl(ctx, input, deps);
  return {
    url: res.url,
    title: extractTitle(res.body),
    markdown: htmlToMarkdown(res.body, res.url),
  };
}

/** Fetch a URL and convert its content to markdown. */
export const toMarkdown = task(
  { name: "scrape.toMarkdown", retry: SCRAPE_RETRY },
  toMarkdownImpl,
);
