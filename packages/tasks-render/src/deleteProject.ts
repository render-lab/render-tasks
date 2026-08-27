import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { DeleteProjectInput, DeleteProjectResult } from "./types.js";

/**
 * Raw implementation of render.deleteProject.
 *
 * Convergent: a missing project (404) returns `alreadyMissing: true`, so cleanup
 * is safe to retry. Does NOT empty environments — the project delete 409s while
 * any environment is non-empty, so the caller deletes the contained
 * services/datastores first, then the project last.
 */
export async function deleteProjectImpl(
  ctx: TaskContext,
  input: DeleteProjectInput,
  deps: RenderDeps = defaultDeps,
): Promise<DeleteProjectResult> {
  const res = await deps.render.deleteProject(input.projectId);
  return {
    projectId: input.projectId,
    deleted: true,
    alreadyMissing: res.alreadyMissing,
  };
}

/** Delete a Render project, treating a missing project as already deleted. */
export const deleteProject = task(
  { name: "render.deleteProject", retry: RENDER_RETRY },
  deleteProjectImpl,
);
