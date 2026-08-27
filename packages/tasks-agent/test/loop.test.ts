import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { loopImpl } from "../src/loop.js";

describe("loopImpl", () => {
  it("runs tools until a final action and returns the answer + history", async () => {
    const step = vi
      .fn()
      .mockResolvedValueOnce({
        type: "tool",
        tool: "echo",
        args: { v: "hi" },
        model: "m",
      })
      .mockResolvedValueOnce({ type: "final", answer: "all done", model: "m" });
    const tools = {
      echo: {
        spec: { name: "echo", description: "", parameters: {} },
        run: vi.fn(async (_ctx: any, a: any) => `echoed:${a.v}`),
      },
    };
    const res = await loopImpl(
      fakeCtx(),
      { goal: "g", maxSteps: 5 },
      { step, tools } as any,
    );
    expect(res.answer).toBe("all done");
    expect(res.stoppedReason).toBe("final");
    expect(res.steps[0]).toMatchObject({ tool: "echo", observation: "echoed:hi" });
    expect(tools.echo.run).toHaveBeenCalledWith(expect.anything(), { v: "hi" });
  });

  it("stops at maxSteps with stoppedReason='maxSteps'", async () => {
    const step = vi.fn(async () => ({
      type: "tool",
      tool: "echo",
      args: {},
      model: "m",
    }));
    const tools = {
      echo: {
        spec: { name: "echo", description: "", parameters: {} },
        run: async (_ctx: unknown) => "x",
      },
    };
    const res = await loopImpl(
      fakeCtx(),
      { goal: "g", maxSteps: 2 },
      { step, tools } as any,
    );
    expect(res.stoppedReason).toBe("maxSteps");
    expect(res.stepCount).toBe(2);
  });

  it("records an error observation and continues when the tool is unknown", async () => {
    const step = vi
      .fn()
      .mockResolvedValueOnce({ type: "tool", tool: "missing", args: {}, model: "m" })
      .mockResolvedValueOnce({ type: "final", answer: "recovered", model: "m" });
    const tools = {
      echo: {
        spec: { name: "echo", description: "", parameters: {} },
        run: async (_ctx: unknown) => "x",
      },
    };
    const res = await loopImpl(fakeCtx(), { goal: "g" }, { step, tools } as any);
    expect(res.answer).toBe("recovered");
    expect(res.steps[0]?.observation).toMatch(/unknown tool/);
  });

  it("restricts dispatch to toolNames when provided", async () => {
    const step = vi
      .fn()
      .mockResolvedValueOnce({ type: "tool", tool: "a", args: {}, model: "m" })
      .mockResolvedValueOnce({ type: "final", answer: "ok", model: "m" });
    const bRun = vi.fn(async (_ctx: any) => "b-ran");
    const tools = {
      a: { spec: { name: "a", description: "", parameters: {} }, run: async (_ctx: unknown) => "a-ran" },
      b: { spec: { name: "b", description: "", parameters: {} }, run: bRun },
    };
    const res = await loopImpl(
      fakeCtx(),
      { goal: "g", toolNames: ["a"] },
      { step, tools } as any,
    );
    // Only tool "a" was exposed to the step function.
    expect(step.mock.calls[0]![0].tools).toEqual([
      { name: "a", description: "", parameters: {} },
    ]);
    expect(res.steps[0]).toMatchObject({ tool: "a", observation: "a-ran" });
    expect(bRun).not.toHaveBeenCalled();
  });

  it("forwards the ledger id into every step call", async () => {
    const step = vi
      .fn()
      .mockResolvedValueOnce({ type: "final", answer: "done", model: "m" });
    const tools = {};
    await loopImpl(fakeCtx(), { goal: "g", ledger: "L1" }, { step, tools } as any);
    expect(step.mock.calls[0]![0].ledger).toBe("L1");
  });
});
