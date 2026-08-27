import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { IssueDetail, SearchIssuesInput } from "./types.js";

/** Raw implementation of linear.searchIssues. */
export async function searchIssuesImpl(
  ctx: TaskContext,
  input: SearchIssuesInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueDetail[]> {
  return deps.linear.searchIssues(input);
}

/** Search/filter issues (e.g. dedupe before creating). */
export const searchIssues = task(
  { name: "linear.searchIssues", retry: LINEAR_RETRY },
  searchIssuesImpl,
);
