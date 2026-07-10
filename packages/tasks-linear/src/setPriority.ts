import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { IssueDetail, SetPriorityInput } from "./types.js";

/** Raw implementation of linear.setPriority. */
export async function setPriorityImpl(
  input: SetPriorityInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueDetail> {
  return deps.linear.setPriority(input);
}

/** linear.setPriority — set an issue's priority (0 none … 4 low). */
export const setPriority = task(
  { name: "linear.setPriority", retry: LINEAR_RETRY },
  setPriorityImpl,
);
