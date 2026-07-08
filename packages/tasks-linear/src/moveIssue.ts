import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { IssueRef, MoveIssueInput } from "./types.js";

/** Raw implementation of linear.moveIssue. */
export async function moveIssueImpl(
  input: MoveIssueInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueRef> {
  return deps.linear.moveIssue(input);
}

/** linear.moveIssue — move an issue to a workflow state. */
export const moveIssue = task(
  { name: "linear.moveIssue", retry: LINEAR_RETRY },
  moveIssueImpl,
);
