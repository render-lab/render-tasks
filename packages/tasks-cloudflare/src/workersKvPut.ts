import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudflareDeps } from "./client.js";
import { CLOUDFLARE_RETRY } from "./retry.js";
import type { WorkersKvPutInput, WorkersKvPutResult } from "./types.js";

/** Raw implementation of cloudflare.workersKvPut. */
export async function workersKvPutImpl(
  ctx: TaskContext,
  input: WorkersKvPutInput,
  deps: CloudflareDeps = defaultDeps,
): Promise<WorkersKvPutResult> {
  const { key } = await deps.cloudflare.workersKvPut(input);
  return { key, stored: true };
}

/** Write a value into a Workers KV namespace. */
export const workersKvPut = task(
  { name: "cloudflare.workersKvPut", retry: CLOUDFLARE_RETRY },
  workersKvPutImpl,
);
