import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudflareDeps } from "./client.js";
import { CLOUDFLARE_RETRY } from "./retry.js";
import type { DeployWorkerInput, DeployWorkerResult } from "./types.js";

/** Raw implementation of cloudflare.deployWorker. */
export async function deployWorkerImpl(
  input: DeployWorkerInput,
  deps: CloudflareDeps = defaultDeps,
): Promise<DeployWorkerResult> {
  const { scriptName } = await deps.cloudflare.deployWorker(input);
  return { scriptName, deployed: true };
}

/** cloudflare.deployWorker — upload/replace a Worker script. */
export const deployWorker = task(
  { name: "cloudflare.deployWorker", retry: CLOUDFLARE_RETRY },
  deployWorkerImpl,
);
