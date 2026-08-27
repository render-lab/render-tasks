import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { ExpireInput, ExpireResult } from "./types.js";

/** Raw implementation of kv.expire — set a key's TTL (false when the key is absent). */
export async function expireImpl(
  ctx: TaskContext,
  input: ExpireInput,
  deps: KvDeps = defaultDeps,
): Promise<ExpireResult> {
  const applied = await deps.kv.expire(input.key, input.ttlSeconds);
  return { applied };
}

/** Set a key's time-to-live in seconds. */
export const expire = task({ name: "kv.expire", retry: KV_RETRY }, expireImpl);
