import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { runToolImpl } from "../src/runTool.js";

describe("runToolImpl", () => {
  it("resolves and runs the named tool, returning { tool, output }", async () => {
    const run = vi.fn(async (_ctx: any, a: any) => `echoed:${a.v}`);
    const tools = {
      echo: { spec: { name: "echo", description: "", parameters: {} }, run },
    };
    const res = await runToolImpl(
      fakeCtx(),
      { tool: "echo", args: { v: "hi" } },
      { tools } as any,
    );
    expect(res).toEqual({ tool: "echo", output: "echoed:hi" });
    expect(run).toHaveBeenCalledWith(expect.anything(), { v: "hi" });
  });

  it("passes {} to the tool when no args are given", async () => {
    const run = vi.fn(async (_ctx: any) => "ran");
    const tools = {
      echo: { spec: { name: "echo", description: "", parameters: {} }, run },
    };
    const res = await runToolImpl(fakeCtx(), { tool: "echo" }, { tools } as any);
    expect(res.output).toBe("ran");
    expect(run).toHaveBeenCalledWith(expect.anything(), {});
  });

  it("throws a clear error when the tool is not in the registry", async () => {
    await expect(
      runToolImpl(fakeCtx(), { tool: "missing" }, { tools: {} } as any),
    ).rejects.toThrow(/unknown tool "missing"/);
  });

  it("lets a tool error propagate so AGENT_RETRY fires", async () => {
    const tools = {
      boom: {
        spec: { name: "boom", description: "", parameters: {} },
        run: async (_ctx: unknown) => {
          throw new Error("tool blew up");
        },
      },
    };
    await expect(
      runToolImpl(fakeCtx(), { tool: "boom" }, { tools } as any),
    ).rejects.toThrow(/tool blew up/);
  });
});
