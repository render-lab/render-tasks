import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { IssueDetail, SearchIssuesInput } from "./types.js";

/** Raw implementation of linear.searchIssues. */
export async function searchIssuesImpl(
  input: SearchIssuesInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueDetail[]> {
  return deps.linear.searchIssues(input);
}

/** linear.searchIssues — search/filter issues (e.g. dedupe before creating). */
export const searchIssues = task(
  { name: "linear.searchIssues", retry: LINEAR_RETRY },
  searchIssuesImpl,
);
