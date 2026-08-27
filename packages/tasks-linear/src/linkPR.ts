import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { LinkPRInput, LinkPRResult } from "./types.js";

/** Raw implementation of linear.linkPR. */
export async function linkPRImpl(
  ctx: TaskContext,
  input: LinkPRInput,
  deps: LinearDeps = defaultDeps,
): Promise<LinkPRResult> {
  return deps.linear.linkPR(input);
}

/** Attach a pull request URL to an issue. */
export const linkPR = task(
  { name: "linear.linkPR", retry: LINEAR_RETRY },
  linkPRImpl,
);
