import { describe, expect, it, vi } from "vitest";
import { task } from "@renderinc/sdk/workflows";
import type { TaskContext } from "@renderinc/sdk/workflows";

import { fakeCtx, localCtx } from "../src/index.js";

const double = task({ name: "testutils.double" }, function double(_ctx: TaskContext, n: number) {
  return n * 2;
});

const sumDoubles = task(
  { name: "testutils.sumDoubles" },
  async function sumDoubles(ctx: TaskContext, a: number, b: number): Promise<number> {
    const [x, y] = await Promise.all([ctx.run(double, a), ctx.run(double, b)]);
    return x + y;
  },
);

describe("fakeCtx", () => {
  it("throws on an unstubbed chained run, naming the task", async () => {
    await expect(sumDoubles.func(fakeCtx(), 1, 2)).rejects.toThrow(/testutils\.double/);
  });

  it("mentions how to stub it, so the failure is actionable", async () => {
    await expect(sumDoubles.func(fakeCtx(), 1, 2)).rejects.toThrow(/fakeCtx\(\{ run \}\)/);
  });

  it("uses a supplied run instead of throwing", async () => {
    const run = vi.fn(async () => 10);
    const ctx = fakeCtx({ run: run as unknown as TaskContext["run"] });

    await expect(sumDoubles.func(ctx, 1, 2)).resolves.toBe(20);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("lets a leaf task run untouched, since it never chains", () => {
    // double is synchronous, so func returns the value rather than a promise.
    expect(double.func(fakeCtx(), 21)).toBe(42);
  });
});

describe("localCtx", () => {
  it("executes chained tasks in-process", async () => {
    await expect(sumDoubles.func(localCtx(), 3, 4)).resolves.toBe(14);
  });

  it("passes itself down, so a chain nests to any depth", async () => {
    const outer = task(
      { name: "testutils.outer" },
      async function outer(ctx: TaskContext, n: number): Promise<number> {
        return ctx.run(sumDoubles, n, n);
      },
    );

    await expect(outer.func(localCtx(), 5)).resolves.toBe(20);
  });

  it("throws a clear error when handed something that is not a task", async () => {
    const ctx = localCtx();
    await expect(
      ctx.run({ name: "nope" } as never),
    ).rejects.toThrow(/not a task definition/);
  });

  it("propagates a failure from a chained task", async () => {
    const boom = task({ name: "testutils.boom" }, function boom(_ctx: TaskContext) {
      throw new Error("inner failed");
    });
    const parent = task(
      { name: "testutils.parent" },
      async function parent(ctx: TaskContext) {
        return ctx.run(boom);
      },
    );

    await expect(parent.func(localCtx())).rejects.toThrow(/inner failed/);
  });
});
