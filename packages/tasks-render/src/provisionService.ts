import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { PROVISION_RETRY } from "./retry.js";
import {
  classifyDeploy,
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

/**
 * Raw implementation of render.provisionService — provision/reconcile a service
 * and observe its deploy.
 *
 * Unlike the poll-by-throwing helper, only *in-progress* deploys throw (to drive
 * the durable re-poll via PROVISION_RETRY). A **terminal deploy failure is a
 * RETURN with `live: false`, not a throw** — SDK 0.6.0's retry is count-based and
 * re-dispatches on any throw, so throwing on a doomed deploy would re-poll it for
 * the full ~20-minute window. Returning lets callers that repair-on-failure
 * (they branch on `live`) act promptly. Transient HTTP errors (429/5xx) from
 * `ensureService`/`getDeploy` still throw and are retried — only the terminal
 * deploy-status path changed from throw to `live: false`.
 */
export async function provisionServiceImpl(
  input: ProvisionServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<ProvisionServiceResult> {
  assertSource(input);
  const { service, deployId, created } = await deps.render.ensureService(input);

  // No deploy to observe yet — throw so the durable retry re-runs and re-polls.
  if (!deployId) {
    throw new Error(`Service "${input.name}" still deploying (no deploy yet)`);
  }

  const { status } = await deps.render.getDeploy(service.id, deployId);
  const gate = classifyDeploy(status);

  // Still building/updating: throw so PROVISION_RETRY re-polls (~15s cadence).
  if (gate === "wait") {
    throw new Error(`Service "${input.name}" still deploying (${status})`);
  }

  // Terminal: "done" -> live, "fail" -> live:false (no throw; see the docblock).
  return { service, created, deployId, status, live: gate === "done" };
}

/** Provision or reconcile a Render service and wait for its deploy. */
export const provisionService = task(
  { name: "render.provisionService", retry: PROVISION_RETRY },
  provisionServiceImpl,
);
