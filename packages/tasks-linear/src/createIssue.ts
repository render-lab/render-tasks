import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { CreateIssueInput, IssueRef } from "./types.js";

/** Raw implementation of linear.createIssue. */
export async function createIssueImpl(
  ctx: TaskContext,
  input: CreateIssueInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueRef> {
  return deps.linear.createIssue(input);
}

/** Create an issue in a team. */
export const createIssue = task(
  { name: "linear.createIssue", retry: LINEAR_RETRY },
  createIssueImpl,
);
