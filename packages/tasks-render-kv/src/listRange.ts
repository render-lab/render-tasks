import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { ListRangeInput, ListRangeResult } from "./types.js";

/** Raw implementation of kv.listRange — read a slice of a list (whole list by default). */
export async function listRangeImpl(
  ctx: TaskContext,
  input: ListRangeInput,
  deps: KvDeps = defaultDeps,
): Promise<ListRangeResult> {
  const values = await deps.kv.listRange(input.key, input.start, input.stop);
  return { values };
}

/** Read a list slice (LRANGE; whole list by default). */
export const listRange = task({ name: "kv.listRange", retry: KV_RETRY }, listRangeImpl);
