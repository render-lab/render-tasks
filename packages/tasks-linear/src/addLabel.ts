import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { AddLabelInput, IssueDetail } from "./types.js";

/** Raw implementation of linear.addLabel. */
export async function addLabelImpl(
  input: AddLabelInput,
  deps: LinearDeps = defaultDeps,
): Promise<IssueDetail> {
  return deps.linear.addLabel(input);
}

/** linear.addLabel — add a label to an issue (merges with existing labels). */
export const addLabel = task(
  { name: "linear.addLabel", retry: LINEAR_RETRY },
  addLabelImpl,
);
