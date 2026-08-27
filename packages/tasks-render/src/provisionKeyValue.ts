import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
import { defaultDeps, type RenderDeps } from "./client.js";
import { PROVISION_RETRY } from "./retry.js";
import { classifyResource, type KeyValueDTO, type ProvisionKeyValueInput } from "./types.js";

/**
 * Raw implementation of render.provisionKeyValue — create + wait ready.
 *
 * Idempotent by name (find-or-create in the port), so the durable poll
 * re-running the whole task finds the in-flight instance rather than creating a
 * duplicate, then waits until `available`.
 */
export async function provisionKeyValueImpl(
  ctx: TaskContext,
  input: ProvisionKeyValueInput,
  deps: RenderDeps = defaultDeps,
): Promise<KeyValueDTO> {
  let latest: KeyValueDTO | undefined;
  await pollGate({
    state: async () => {
      latest = await deps.render.ensureKeyValue(input);
      return classifyResource(latest.status);
    },
    onDone: async () => undefined,
    waitMessage: `Key Value "${input.name}" still provisioning (${latest?.status})`,
    failMessage: `Key Value "${input.name}" provisioning failed (${latest?.status})`,
  });
  return latest!;
}

/** Create a Render Key Value and wait until available. */
export const provisionKeyValue = task(
  { name: "render.provisionKeyValue", retry: PROVISION_RETRY },
  provisionKeyValueImpl,
);
