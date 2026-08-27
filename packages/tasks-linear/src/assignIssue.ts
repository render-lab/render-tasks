import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { AssignIssueInput, IssueDetail } from "./types.js";

/** Raw implementation of linear.assignIssue. */
export async function assignIssueImpl(
  ctx: TaskContext,
  input: AssignIssueInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueDetail> {
  return deps.linear.assignIssue(input);
}

/** Assign an issue to a user. */
export const assignIssue = task(
  { name: "linear.assignIssue", retry: LINEAR_RETRY },
  assignIssueImpl,
);
