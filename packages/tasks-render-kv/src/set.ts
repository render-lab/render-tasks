import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { SetInput, SetResult } from "./types.js";

/** Raw implementation of kv.set — write a string value with an optional TTL. */
export async function setImpl(input: SetInput, deps: KvDeps = defaultDeps): Promise<SetResult> {
  await deps.kv.set(input.key, input.value, input.ttlSeconds);
  return { ok: true };
}

/** kv.set — write a key (optional `ttlSeconds`). */
export const set = task({ name: "kv.set", retry: KV_RETRY }, setImpl);
