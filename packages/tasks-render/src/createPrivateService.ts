import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
import { defaultDeps, type RenderDeps } from "./client.js";
import { PROVISION_RETRY } from "./retry.js";
import {
  classifyDeploy,
  type CreatePrivateServiceInput,
  type CreatePrivateServiceResult,
  type DeployStatus,
} from "./types.js";

/**
 * Raw implementation of render.createPrivateService — provision + wait ready.
 *
 * A private service is reached over plain private-network HTTP; the only
 * pack-worthy verb is provisioning it (ADR-0015). The create is idempotent by
 * name (find-or-create in the port), so the durable poll re-running the whole
 * task does NOT create a duplicate — it finds the service and waits on its
 * initial deploy until `live`.
 */
export async function createPrivateServiceImpl(
  ctx: TaskContext,
  input: CreatePrivateServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<CreatePrivateServiceResult> {
  if (!input.repo && !input.image) {
    throw new Error(
      "render.createPrivateService requires a source: pass { repo } (+ optional branch) or { image }.",
    );
  }
  let serviceId = "";
  let url: string | null = null;
  let status: DeployStatus = "created";
  await pollGate({
    state: async () => {
      const { service, deployId } = await deps.render.ensurePrivateService(input);
      serviceId = service.id;
      url = service.url;
      if (!deployId) return "wait";
      const deploy = await deps.render.getDeploy(service.id, deployId);
      status = deploy.status;
      return classifyDeploy(status);
    },
    onDone: async () => undefined,
    waitMessage: `Private service "${input.name}" still deploying (${status})`,
    failMessage: `Private service "${input.name}" deploy failed (${status})`,
  });
  return { serviceId, name: input.name, status, live: true, url };
}

/** Provision a private service and wait until live. */
export const createPrivateService = task(
  { name: "render.createPrivateService", retry: PROVISION_RETRY },
  createPrivateServiceImpl,
);
