import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type {
  DeployDiagnosticsResult,
  GetDeployDiagnosticsInput,
} from "./types.js";

/** Raw implementation of render.getDeployDiagnostics. */
export async function getDeployDiagnosticsImpl(
  ctx: TaskContext,
  input: GetDeployDiagnosticsInput,
  deps: RenderDeps = defaultDeps,
): Promise<DeployDiagnosticsResult> {
  const deploy = await deps.render.getDeploy(input.serviceId, input.deployId);
  const logs = await deps.render.listLogs({
    resourceIds: [input.serviceId],
    ownerId: input.ownerId,
    // GET /v1/logs has no deploy filter, so scope by recency: start at the
    // deploy's creation time instead of pulling the whole service history.
    startTime: deploy.createdAt || undefined,
    maxBytes: input.maxBytes ?? 128_000,
    maxLines: input.maxLines ?? 200,
  });
  return {
    deploy: {
      id: deploy.id,
      serviceId: deploy.serviceId,
      status: deploy.status,
      commitId: deploy.commitId,
      createdAt: deploy.createdAt ?? "",
      updatedAt: deploy.updatedAt ?? "",
      finishedAt: deploy.finishedAt ?? null,
    },
    logs: logs.lines,
    failureReason: deploy.failureReason ?? null,
    truncated: logs.truncated,
    nextStartTime: logs.nextStartTime,
  };
}

/** Return bounded deploy status and log diagnostics. */
export const getDeployDiagnostics = task(
  { name: "render.getDeployDiagnostics", retry: RENDER_RETRY },
  getDeployDiagnosticsImpl,
);
