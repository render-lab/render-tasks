import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { DeleteInput, DeleteResult } from "./types.js";

/** Raw implementation of kv.delete — remove keys, returning how many existed. */
export async function deleteKeysImpl(
  ctx: TaskContext,
  input: DeleteInput,
  deps: KvDeps = defaultDeps,
): Promise<DeleteResult> {
  const deleted = await deps.kv.del(input.keys);
  return { deleted };
}

/** Remove one or more keys. */
export const deleteKeys = task({ name: "kv.delete", retry: KV_RETRY }, deleteKeysImpl);
