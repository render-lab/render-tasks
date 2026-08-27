import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
import { defaultDeps, type RenderDeps } from "./client.js";
import { PROVISION_RETRY } from "./retry.js";
import { classifyResource, type PostgresDTO, type ProvisionPostgresInput } from "./types.js";

/**
 * Raw implementation of render.provisionPostgres — create + wait ready.
 *
 * The create is idempotent by name (find-or-create in the port), so the durable
 * poll re-running the whole task does NOT provision a duplicate: it finds the
 * in-flight instance and keeps waiting until `available`.
 */
export async function provisionPostgresImpl(
  ctx: TaskContext,
  input: ProvisionPostgresInput,
  deps: RenderDeps = defaultDeps,
): Promise<PostgresDTO> {
  let latest: PostgresDTO | undefined;
  await pollGate({
    state: async () => {
      latest = await deps.render.ensurePostgres(input);
      return classifyResource(latest.status);
    },
    onDone: async () => undefined,
    waitMessage: `Postgres "${input.name}" still provisioning (${latest?.status})`,
    failMessage: `Postgres "${input.name}" provisioning failed (${latest?.status})`,
  });
  return latest!;
}

/** Create a Render Postgres and wait until available. */
export const provisionPostgres = task(
  { name: "render.provisionPostgres", retry: PROVISION_RETRY },
  provisionPostgresImpl,
);
