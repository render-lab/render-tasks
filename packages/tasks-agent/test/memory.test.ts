import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { memoryImpl } from "../src/memory.js";
import type { MemoryKvPort } from "../src/memory.js";

/** In-memory fake KV port for hermetic tests. */
function fakeKv(seed: Record<string, string> = {}): MemoryKvPort & {
  store: Map<string, string>;
} {
  const store = new Map(Object.entries(seed));
  return {
    store,
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  };
}

describe("memoryImpl", () => {
  it("get returns { key, value } for a present key", async () => {
    const kv = fakeKv({ scratch: "remembered" });
    const res = await memoryImpl(fakeCtx(), { op: "get", key: "scratch" }, { kv });
    expect(res).toEqual({ key: "scratch", value: "remembered" });
  });

  it("get returns null value for a missing key", async () => {
    const kv = fakeKv();
    const res = await memoryImpl(fakeCtx(), { op: "get", key: "nope" }, { kv });
    expect(res).toEqual({ key: "nope", value: null });
  });

  it("set writes the value and returns { key, ok: true }", async () => {
    const kv = fakeKv();
    const res = await memoryImpl(
      fakeCtx(),
      { op: "set", key: "k", value: "v" },
      { kv },
    );
    expect(res).toEqual({ key: "k", ok: true });
    expect(kv.set).toHaveBeenCalledWith("k", "v");
    expect(kv.store.get("k")).toBe("v");
  });

  it("throws a clear error when no kv is injected", async () => {
    await expect(
      memoryImpl(fakeCtx(), { op: "get", key: "k" }, {}),
    ).rejects.toThrow(/no KV store configured — inject deps\.kv/);
  });

  it("throws when set is called without a value", async () => {
    const kv = fakeKv();
    await expect(
      memoryImpl(fakeCtx(), { op: "set", key: "k" }, { kv }),
    ).rejects.toThrow(/requires a value/);
  });
});
