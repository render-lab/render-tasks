import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { CreateProjectInput, ProjectRef } from "./types.js";

/** Raw implementation of linear.createProject. */
export async function createProjectImpl(
  input: CreateProjectInput,
  deps: LinearDeps = defaultDeps,
): Promise<ProjectRef> {
  return deps.linear.createProject(input);
}

/** linear.createProject — create a project spanning one or more teams. */
export const createProject = task(
  { name: "linear.createProject", retry: LINEAR_RETRY },
  createProjectImpl,
);
