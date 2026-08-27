import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { IncrInput, IncrResult } from "./types.js";

/** Raw implementation of kv.incr — atomically add `by` (default 1) and return the new value. */
export async function incrImpl(ctx: TaskContext, input: IncrInput, deps: KvDeps = defaultDeps): Promise<IncrResult> {
  const value = await deps.kv.incrBy(input.key, input.by ?? 1);
  return { value };
}

/** Atomic counter increment. */
export const incr = task({ name: "kv.incr", retry: KV_RETRY }, incrImpl);
