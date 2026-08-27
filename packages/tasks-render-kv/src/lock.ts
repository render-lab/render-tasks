import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { LockInput, LockResult, UnlockInput, UnlockResult } from "./types.js";

/**
 * Raw implementation of kv.lock — try to acquire a distributed lock.
 *
 * `SET key token NX EX ttl`: succeeds only if the key is unset, and auto-expires
 * after `ttlSeconds` so a crashed holder can't deadlock. The dedupe/idempotency
 * guard for workflows. Pair with `kv.unlock` and a unique `token` per holder.
 */
export async function lockImpl(ctx: TaskContext, input: LockInput, deps: KvDeps = defaultDeps): Promise<LockResult> {
  const acquired = await deps.kv.setNx(input.key, input.token, input.ttlSeconds);
  return { acquired };
}

/** Try to acquire a TTL'd distributed lock (non-blocking). */
export const lock = task({ name: "kv.lock", retry: KV_RETRY }, lockImpl);

/**
 * Raw implementation of kv.unlock — release a lock this holder owns.
 *
 * Compare-and-delete against `token` (a single Lua step), so a stale holder
 * whose TTL already lapsed and was re-acquired by someone else cannot delete the
 * new holder's lock.
 */
export async function unlockImpl(
  ctx: TaskContext,
  input: UnlockInput,
  deps: KvDeps = defaultDeps,
): Promise<UnlockResult> {
  const released = await deps.kv.delIfEquals(input.key, input.token);
  return { released };
}

/** Release a lock only if this token still holds it. */
export const unlock = task({ name: "kv.unlock", retry: KV_RETRY }, unlockImpl);
