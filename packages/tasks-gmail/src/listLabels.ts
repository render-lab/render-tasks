import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { ListLabelsResult } from "./types.js";

/**
 * Raw implementation of gmail.listLabels.
 *
 * `modifyLabels` takes label ids, and `createLabel` only returns the id of a
 * label you just made, so without this there was no way to act on a label that
 * already existed.
 */
export async function listLabelsImpl(
  ctx: TaskContext,
  deps: GmailDeps = defaultDeps,
): Promise<ListLabelsResult> {
  return { labels: await deps.gmail.listLabels() };
}

/** List every label on the account, so names can be resolved to ids. */
export const listLabels = task(
  { name: "gmail.listLabels", retry: GMAIL_RETRY },
  listLabelsImpl,
);
