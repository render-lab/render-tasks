import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { AssignIssueInput, IssueDetail } from "./types.js";

/** Raw implementation of linear.assignIssue. */
export async function assignIssueImpl(
  input: AssignIssueInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueDetail> {
  return deps.linear.assignIssue(input);
}

/** linear.assignIssue — assign an issue to a user. */
export const assignIssue = task(
  { name: "linear.assignIssue", retry: LINEAR_RETRY },
  assignIssueImpl,
);
