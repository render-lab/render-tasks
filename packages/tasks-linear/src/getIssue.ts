import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { GetIssueInput, IssueDetail } from "./types.js";

/** Raw implementation of linear.getIssue. */
export async function getIssueImpl(
  ctx: TaskContext,
  input: GetIssueInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueDetail> {
  return deps.linear.getIssue(input);
}

/** Fetch one issue by id or identifier. */
export const getIssue = task(
  { name: "linear.getIssue", retry: LINEAR_RETRY },
  getIssueImpl,
);
