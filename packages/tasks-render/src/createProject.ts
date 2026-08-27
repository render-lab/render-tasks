import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { CreateProjectInput, CreateProjectResult } from "./types.js";

/**
 * Raw implementation of render.createProject — find-or-create a project by name.
 *
 * Idempotent by name (find-or-create in the port), so a retried or resumed
 * deploy reuses the same project and its single environment rather than
 * duplicating it. Returns the project plus that environment's id, which callers
 * thread into `provisionService`/`provisionPostgres`/`provisionKeyValue` as
 * `environmentId`.
 */
export async function createProjectImpl(
  ctx: TaskContext,
  input: CreateProjectInput,
  deps: RenderDeps = defaultDeps,
): Promise<CreateProjectResult> {
  const { project, environmentId } = await deps.render.ensureProject(input);
  return { project, environmentId };
}

/** Find-or-create a Render project with a single environment. */
export const createProject = task(
  { name: "render.createProject", retry: RENDER_RETRY },
  createProjectImpl,
);
