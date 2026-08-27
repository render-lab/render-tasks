import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { ListPushInput, ListPushResult } from "./types.js";

/** Raw implementation of kv.listPush — append values to a list, optionally refreshing its TTL. */
export async function listPushImpl(
  ctx: TaskContext,
  input: ListPushInput,
  deps: KvDeps = defaultDeps,
): Promise<ListPushResult> {
  const length = await deps.kv.listPush(input.key, input.values, input.ttlSeconds);
  return { length };
}

/** Append values to a list (RPUSH), optionally refreshing its TTL. */
export const listPush = task({ name: "kv.listPush", retry: KV_RETRY }, listPushImpl);
