import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { IssueRef, ListCycleIssuesInput } from "./types.js";

/** Raw implementation of linear.listCycleIssues. */
export async function listCycleIssuesImpl(
  ctx: TaskContext,
  input: ListCycleIssuesInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueRef[]> {
  return deps.linear.listCycleIssues(input);
}

/** Issues in a team's cycle (active cycle if omitted). */
export const listCycleIssues = task(
  { name: "linear.listCycleIssues", retry: LINEAR_RETRY },
  listCycleIssuesImpl,
);
