import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { awaitDeploy, awaitDeployImpl } from "./awaitDeploy.js";
import { defaultDeps, type RenderDeps } from "./client.js";
import { ensureService, type EnsureServiceResult } from "./ensureService.js";
import { ORCHESTRATOR_RETRY } from "./retry.js";
import type { AwaitDeployInput, AwaitDeployResult, ProvisionServiceInput, ProvisionServiceResult } from "./types.js";

export interface ProvisionServiceDeps extends RenderDeps {
  ensureService: (input: ProvisionServiceInput) => Promise<EnsureServiceResult>;
  awaitDeploy?: (input: AwaitDeployInput) => Promise<AwaitDeployResult>;
}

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

/** Reconcile once, then let the read-only child retry its own deploy checks. */
export async function provisionServiceImpl(
  ctx: TaskContext,
  input: ProvisionServiceInput,
  deps?: ProvisionServiceDeps,
): Promise<ProvisionServiceResult> {
  assertSource(input);
  const ensured = deps ? await deps.ensureService(input) : await ctx.run(ensureService, input);
  const port = (deps ?? defaultDeps).render;
  const deployId = ensured.deployId ?? await port.waitForInitialDeployId?.(ensured.service.id);
  if (!deployId) throw new Error(`Service "${input.name}" still deploying (no deploy yet)`);
  const query = { serviceId: ensured.service.id, deployId, returnOnFailure: true };
  const observe = deps?.awaitDeploy ?? (deps
    ? (query: AwaitDeployInput) => awaitDeployImpl(ctx, query, deps)
    : (query: AwaitDeployInput) => ctx.run(awaitDeploy, query));
  const observed = await observe(query);
  return { ...ensured, deployId, status: observed.status, live: observed.live };
}

export const provisionService = task(
  { name: "render.provisionService", retry: ORCHESTRATOR_RETRY },
  provisionServiceImpl,
);
