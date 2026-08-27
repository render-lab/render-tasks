import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { ensureService as ensureServiceTask, type EnsureServiceResult } from "./ensureService.js";
import { PROVISION_RETRY } from "./retry.js";
import {
  classifyDeploy,
  type ProvisionServiceInput,
  type ProvisionServiceResult,
} from "./types.js";

/**
 * Deps for `provisionService`: the port (for the Phase-2 `getDeploy` poll) plus
 * the Phase-1 `ensureService` collaborator. In production `ensureService` is the
 * **wrapped** `render.ensureService` task, so the find-or-create runs as a
 * durable subtask that the SDK replays from its checkpoint cache on re-dispatch
 * (ADR-0004/ADR-0012 injection seam). Tests inject a fake.
 */
export interface ProvisionServiceDeps extends RenderDeps {
  ensureService: (input: ProvisionServiceInput) => Promise<EnsureServiceResult>;
}

/**
 * Real deps: the shared port + the wrapped Phase-1 subtask. `ensureService` is
 * dispatched with ctx.run so it stays the *wrapped* (checkpointed)
 * task, not the impl — mirroring how `agent.loop` keeps `agent.step` durable.
 */
const provisionDefaultDeps = (ctx: TaskContext): ProvisionServiceDeps => ({
  ...defaultDeps,
  ensureService: async (input) => ctx.run(ensureServiceTask, input),
});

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
 * and observe its deploy, in two phases:
 *
 * - **Phase 1 (once):** `deps.ensureService` — the find-or-create-by-name that
 *   lists/creates `/services`. In production this is the wrapped
 *   `render.ensureService` subtask, so it runs *once* and replays from the SDK
 *   checkpoint cache when PROVISION_RETRY re-dispatches this task.
 * - **Phase 2 (the durable re-poll):** read the deploy by id via `getDeploy`
 *   ONLY — never re-listing `/services`. Re-listing on every 15s poll is exactly
 *   what sustained the production 429 storm; polling by id keeps each re-dispatch
 *   to a single cheap `/services/{id}/deploys/{id}` read (ADR-0025).
 *
 * Only *in-progress* deploys throw (to drive the re-poll). A **terminal deploy
 * failure is a RETURN with `live: false`, not a throw** — SDK 0.6.0's retry is
 * count-based and re-dispatches on any throw, so throwing on a doomed deploy
 * would re-poll it for the full ~20-minute window. Returning lets repair-on-
 * failure callers (they branch on `live`) act promptly. Transient HTTP errors
 * (429/5xx) from either phase still throw and are retried — and the shared client
 * now absorbs a 429 burst in-process first (RENDER_HTTP_BACKOFF).
 */
export async function provisionServiceImpl(
  ctx: TaskContext,
  input: ProvisionServiceInput,
  deps: ProvisionServiceDeps = provisionDefaultDeps(ctx),
): Promise<ProvisionServiceResult> {
  assertSource(input);
  // Phase 1: find-or-create (durable subtask; runs once, then replays on re-poll).
  const { service, deployId, created } = await deps.ensureService(input);

  // No deploy to observe yet — throw so the durable retry re-runs and re-polls.
  if (!deployId) {
    throw new Error(`Service "${input.name}" still deploying (no deploy yet)`);
  }

  // Phase 2: poll the deploy by id — no /services re-list on re-dispatch.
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
