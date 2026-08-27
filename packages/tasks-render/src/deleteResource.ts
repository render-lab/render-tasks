import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { DeleteResourceInput, DeleteResourceResult } from "./types.js";

/** Raw implementation of render.deleteResource. */
export async function deleteResourceImpl(
  ctx: TaskContext,
  input: DeleteResourceInput,
  deps: RenderDeps = defaultDeps,
): Promise<DeleteResourceResult> {
  let res: { alreadyMissing: boolean };
  switch (input.kind) {
    case "service":
      res = await deps.render.deleteService(input.id);
      break;
    case "postgres":
      res = await deps.render.deletePostgres(input.id);
      break;
    case "keyValue":
      res = await deps.render.deleteKeyValue(input.id);
      break;
    case "disk":
      res = await deps.render.deleteDisk(input.id);
      break;
    default: {
      const _exhaustive: never = input;
      return _exhaustive;
    }
  }
  return {
    kind: input.kind,
    id: input.id,
    deleted: true,
    alreadyMissing: res.alreadyMissing,
  };
}

/** Delete a Render resource, treating missing resources as already deleted. */
export const deleteResource = task(
  { name: "render.deleteResource", retry: RENDER_RETRY },
  deleteResourceImpl,
);
