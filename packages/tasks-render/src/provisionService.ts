import { task } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
import { defaultDeps, type RenderDeps } from "./client.js";
import { PROVISION_RETRY } from "./retry.js";
import {
  classifyDeploy,
  type DeployStatus,
  type ProvisionServiceInput,
  type ProvisionServiceResult,
} from "./types.js";

function assertSource(input: ProvisionServiceInput): void {
  if (input.type === "static_site") {
    if (!input.repo) throw new Error("render.provisionService static sites require { repo }.");
    return;
  }
  if (input.type === "private_service" && "image" in input && input.image) return;
  if (!input.repo) {
    throw new Error("render.provisionService requires a source: pass { repo } or supported { image }.");
  }
}

/** Raw implementation of render.provisionService. */
export async function provisionServiceImpl(
  input: ProvisionServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<ProvisionServiceResult> {
  assertSource(input);
  let service: ProvisionServiceResult["service"] | undefined;
  let deployId: string | null = null;
  let created = false;
  let status: DeployStatus = "created";
  await pollGate({
    state: async () => {
      const ensured = await deps.render.ensureService(input);
      service = ensured.service;
      deployId = ensured.deployId;
      created = ensured.created;
      if (!deployId) return "wait";
      const deploy = await deps.render.getDeploy(ensured.service.id, deployId);
      status = deploy.status;
      return classifyDeploy(status);
    },
    onDone: async () => undefined,
    waitMessage: `Service "${input.name}" still deploying (${status})`,
    failMessage: `Service "${input.name}" deploy failed (${status})`,
  });
  return { service: service!, created, deployId, status, live: true };
}

/** Provision or reconcile a Render service and wait for its deploy. */
export const provisionService = task(
  { name: "render.provisionService", retry: PROVISION_RETRY },
  provisionServiceImpl,
);
