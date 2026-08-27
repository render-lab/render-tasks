import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { CreateLabelInput, CreateLabelResult } from "./types.js";

/** Raw implementation of gmail.createLabel. */
export async function createLabelImpl(
  ctx: TaskContext,
  input: CreateLabelInput,
  deps: GmailDeps = defaultDeps,
): Promise<CreateLabelResult> {
  return deps.gmail.createLabel(input.name);
}

/** Create a user label, returning its id and name. */
export const createLabel = task(
  { name: "gmail.createLabel", retry: GMAIL_RETRY },
  createLabelImpl,
);
