import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { GetInput, GetResult } from "./types.js";

/** Raw implementation of kv.get — read a string value (null when absent). */
export async function getImpl(ctx: TaskContext, input: GetInput, deps: KvDeps = defaultDeps): Promise<GetResult> {
  const value = await deps.kv.get(input.key);
  return { value };
}

/** Read a key's string value. */
export const get = task({ name: "kv.get", retry: KV_RETRY }, getImpl);
