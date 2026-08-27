import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getImpl } from "../src/get.js";
import { setImpl } from "../src/set.js";
import { incrImpl } from "../src/incr.js";
import { expireImpl } from "../src/expire.js";
import { deleteKeysImpl } from "../src/delete.js";
import { lockImpl, unlockImpl } from "../src/lock.js";
import { listPushImpl } from "../src/listPush.js";
import { listRangeImpl } from "../src/listRange.js";
import type { KvDeps, KvPort } from "../src/client.js";

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<KvPort>): KvDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    kv: {
      get: port.get ?? (notCalled("get") as any),
      set: port.set ?? (notCalled("set") as any),
      incrBy: port.incrBy ?? (notCalled("incrBy") as any),
      expire: port.expire ?? (notCalled("expire") as any),
      del: port.del ?? (notCalled("del") as any),
      setNx: port.setNx ?? (notCalled("setNx") as any),
      delIfEquals: port.delIfEquals ?? (notCalled("delIfEquals") as any),
      listPush: port.listPush ?? (notCalled("listPush") as any),
      listRange: port.listRange ?? (notCalled("listRange") as any),
    },
  };
}

describe("getImpl", () => {
  it("returns the port value", async () => {
    const get = vi.fn(async () => "v");
    expect(await getImpl(fakeCtx(), { key: "k" }, fakeDeps({ get }))).toEqual({ value: "v" });
    expect(get).toHaveBeenCalledWith("k");
  });
  it("returns null for an absent key", async () => {
    expect(await getImpl(fakeCtx(), { key: "k" }, fakeDeps({ get: async () => null }))).toEqual({
      value: null,
    });
  });
});

describe("setImpl", () => {
  it("forwards key/value/ttl and reports ok", async () => {
    const set = vi.fn(async () => {});
    const res = await setImpl(fakeCtx(), { key: "k", value: "v", ttlSeconds: 60 }, fakeDeps({ set }));
    expect(set).toHaveBeenCalledWith("k", "v", 60);
    expect(res).toEqual({ ok: true });
  });
  it("omits ttl when not given", async () => {
    const set = vi.fn(async () => {});
    await setImpl(fakeCtx(), { key: "k", value: "v" }, fakeDeps({ set }));
    expect(set).toHaveBeenCalledWith("k", "v", undefined);
  });
});

describe("incrImpl", () => {
  it("defaults the step to 1", async () => {
    const incrBy = vi.fn(async () => 5);
    const res = await incrImpl(fakeCtx(), { key: "k" }, fakeDeps({ incrBy }));
    expect(incrBy).toHaveBeenCalledWith("k", 1);
    expect(res).toEqual({ value: 5 });
  });
  it("passes an explicit step (incl. negative)", async () => {
    const incrBy = vi.fn(async () => 8);
    await incrImpl(fakeCtx(), { key: "k", by: -2 }, fakeDeps({ incrBy }));
    expect(incrBy).toHaveBeenCalledWith("k", -2);
  });
});

describe("expireImpl", () => {
  it("reports whether the TTL was applied", async () => {
    expect(
      await expireImpl(fakeCtx(), { key: "k", ttlSeconds: 30 }, fakeDeps({ expire: async () => true })),
    ).toEqual({ applied: true });
    expect(
      await expireImpl(fakeCtx(), { key: "k", ttlSeconds: 30 }, fakeDeps({ expire: async () => false })),
    ).toEqual({ applied: false });
  });
});

describe("deleteKeysImpl", () => {
  it("returns the number of keys removed", async () => {
    const del = vi.fn(async () => 2);
    const res = await deleteKeysImpl(fakeCtx(), { keys: ["a", "b"] }, fakeDeps({ del }));
    expect(del).toHaveBeenCalledWith(["a", "b"]);
    expect(res).toEqual({ deleted: 2 });
  });
});

describe("lockImpl / unlockImpl", () => {
  it("acquires via SET NX EX", async () => {
    const setNx = vi.fn(async () => true);
    const res = await lockImpl(fakeCtx(), { key: "job:1", token: "t1", ttlSeconds: 30 }, fakeDeps({ setNx }));
    expect(setNx).toHaveBeenCalledWith("job:1", "t1", 30);
    expect(res).toEqual({ acquired: true });
  });
  it("reports contention when the lock is held", async () => {
    const res = await lockImpl(
      fakeCtx(),
      { key: "job:1", token: "t2", ttlSeconds: 30 },
      fakeDeps({ setNx: async () => false }),
    );
    expect(res).toEqual({ acquired: false });
  });
  it("releases only when the token matches (compare-and-delete)", async () => {
    const delIfEquals = vi.fn(async () => true);
    const res = await unlockImpl(fakeCtx(), { key: "job:1", token: "t1" }, fakeDeps({ delIfEquals }));
    expect(delIfEquals).toHaveBeenCalledWith("job:1", "t1");
    expect(res).toEqual({ released: true });
  });
});

describe("listPushImpl", () => {
  it("forwards key/values/ttl and returns the new length", async () => {
    const listPush = vi.fn(async () => 3);
    const res = await listPushImpl(
      fakeCtx(),
      { key: "k", values: ["a", "b"], ttlSeconds: 60 },
      fakeDeps({ listPush }),
    );
    expect(listPush).toHaveBeenCalledWith("k", ["a", "b"], 60);
    expect(res).toEqual({ length: 3 });
  });
  it("omits ttl when not given", async () => {
    const listPush = vi.fn(async () => 1);
    await listPushImpl(fakeCtx(), { key: "k", values: ["a"] }, fakeDeps({ listPush }));
    expect(listPush).toHaveBeenCalledWith("k", ["a"], undefined);
  });
});

describe("listRangeImpl", () => {
  it("defaults to the whole list", async () => {
    const listRange = vi.fn(async () => ["a", "b"]);
    const res = await listRangeImpl(fakeCtx(), { key: "k" }, fakeDeps({ listRange }));
    expect(listRange).toHaveBeenCalledWith("k", undefined, undefined);
    expect(res).toEqual({ values: ["a", "b"] });
  });
  it("passes explicit bounds", async () => {
    const listRange = vi.fn(async () => ["b"]);
    await listRangeImpl(fakeCtx(), { key: "k", start: 1, stop: 1 }, fakeDeps({ listRange }));
    expect(listRange).toHaveBeenCalledWith("k", 1, 1);
  });
});
