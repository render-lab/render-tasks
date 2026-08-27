import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudflareDeps } from "./client.js";
import { CLOUDFLARE_RETRY } from "./retry.js";
import type { WorkersKvGetInput, WorkersKvGetResult } from "./types.js";

/** Raw implementation of cloudflare.workersKvGet. */
export async function workersKvGetImpl(
  ctx: TaskContext,
  input: WorkersKvGetInput,
  deps: CloudflareDeps = defaultDeps,
): Promise<WorkersKvGetResult> {
  return deps.cloudflare.workersKvGet(input);
}

/** Read a value from a Workers KV namespace (null if absent). */
export const workersKvGet = task(
  { name: "cloudflare.workersKvGet", retry: CLOUDFLARE_RETRY },
  workersKvGetImpl,
);
