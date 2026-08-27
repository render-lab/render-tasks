import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_PROVISION_RETRY, classifyIndex } from "./retry.js";
import type { IndexDTO, ProvisionIndexInput } from "./types.js";

/**
 * Raw implementation of pinecone.provisionIndex. Find-or-create: the port's
 * `ensureIndex` reads the index first, creates only on not-found, and rejects an
 * immutable mismatch (dimension/metric/cloud/region) before returning. This impl
 * then polls by throwing — `pollGate` re-runs the check each durable attempt
 * until the index reports `Ready`, throws a terminal error if it enters
 * `Terminating`, and returns the ready DTO once provisioning finishes.
 */
export async function provisionIndexImpl(
  ctx: TaskContext,
  input: ProvisionIndexInput,
  deps: PineconeDeps = defaultDeps,
): Promise<IndexDTO> {
  let latest: IndexDTO | undefined;
  await pollGate({
    state: async () => {
      latest = await deps.pinecone.ensureIndex(input);
      return classifyIndex(latest.status);
    },
    onDone: async () => undefined,
    waitMessage: `Pinecone index "${input.name}" is still provisioning`,
    failMessage: `Pinecone index "${input.name}" entered terminal status ${latest?.status}`,
  });
  return latest!;
}

/** Find-or-create an index, then wait until it is Ready. */
export const provisionIndex = task(
  { name: "pinecone.provisionIndex", retry: PINECONE_PROVISION_RETRY },
  provisionIndexImpl,
);
