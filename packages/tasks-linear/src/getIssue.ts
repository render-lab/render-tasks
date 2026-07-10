import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { GetIssueInput, IssueDetail } from "./types.js";

/** Raw implementation of linear.getIssue. */
export async function getIssueImpl(
  input: GetIssueInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueDetail> {
  return deps.linear.getIssue(input);
}

/** linear.getIssue — fetch one issue by id or identifier. */
export const getIssue = task(
  { name: "linear.getIssue", retry: LINEAR_RETRY },
  getIssueImpl,
);
