import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { AGENT_RETRY } from "./retry.js";
import type { MemoryInput, MemoryResult } from "./types.js";

/**
 * The slice of a KV store the agent scratchpad needs: read and write a string by
 * key. Structurally compatible with `@render-lab/tasks-render-kv`'s `KvPort`, but
 * this package takes no dependency on it — the caller wires the store in. Values
 * are plain strings (serialize/deserialize structured data at the call site).
 */
export interface MemoryKvPort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

/**
 * Dependency of agent.memory: a KV port. There is **no default** — a scratchpad
 * with no backing store would silently lose writes — so it must be injected (e.g.
 * from `@render-lab/tasks-render-kv`). `kv` is optional on the type only so the
 * default deps object can exist; `requireKv` fails close when it's missing.
 */
export interface MemoryDeps {
  kv?: MemoryKvPort;
}

export const memoryDefaultDeps: MemoryDeps = {};

/** Assert the KV port is available, failing close with a clear message. */
export function requireKv(deps: MemoryDeps): MemoryKvPort {
  if (!deps.kv) {
    throw new Error(
      "agent.memory: no KV store configured — inject deps.kv (e.g. from " +
        "@render-lab/tasks-render-kv) with { get(key), set(key, value) }.",
    );
  }
  return deps.kv;
}

/**
 * Raw implementation of agent.memory — a KV-backed scratchpad that persists across
 * agent runs. `get` reads a key (returns `null` when absent); `set` writes a
 * value. The KV port is required and injected by the caller.
 */
export async function memoryImpl(
  ctx: TaskContext,
  input: MemoryInput,
  deps: MemoryDeps = memoryDefaultDeps,
): Promise<MemoryResult> {
  const kv = requireKv(deps);

  if (input.op === "get") {
    const value = await kv.get(input.key);
    return { key: input.key, value };
  }

  if (input.op === "set") {
    if (input.value === undefined) {
      throw new Error(
        `agent.memory: "set" requires a value for key "${input.key}".`,
      );
    }
    await kv.set(input.key, input.value);
    return { key: input.key, ok: true };
  }

  throw new Error(
    `agent.memory: unknown op "${(input as { op: string }).op}" (expected "get" or "set").`,
  );
}

/** KV-backed scratchpad across runs. */
export const memory = task(
  { name: "agent.memory", retry: AGENT_RETRY },
  memoryImpl,
);
