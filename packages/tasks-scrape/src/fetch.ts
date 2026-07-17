import { task } from "@renderinc/sdk/workflows";
import { SCRAPE_RETRY } from "./retry.js";
import { fetchUrlImpl } from "./fetchCore.js";

// Impl lives in the task-free ./fetchCore module so sibling scrape tasks can
// reuse it without registering scrape.fetch. Re-exported for backward compat.
export { fetchUrlImpl } from "./fetchCore.js";

/** Fetch a URL and return status + body. */
export const fetchUrl = task(
  { name: "scrape.fetch", retry: SCRAPE_RETRY },
  fetchUrlImpl,
);
