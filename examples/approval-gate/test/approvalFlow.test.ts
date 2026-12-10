import { describe, expect, it, vi } from "vitest";
import type { FlowContext } from "@renderinc/sdk/workflows";
import { approvalFlowImpl } from "../src/approvalFlow.js";

function context(read: () => string[] | null) {
  const thread = { channel: "C1", ts: "1.1" };
  const ctx = {
    step: vi.fn(async (name: string, resolve: () => unknown) => name === "loadConfig" ? resolve() : read()),
    invoke: vi.fn(async (task: { name: string }) => task.name === "slack.openThread" ? thread : { delivered: true }),
    sleep: vi.fn(async () => {}),
  };
  return { ctx, run: () => approvalFlowImpl(ctx as unknown as FlowContext, { channel: "C1" }) };
}

describe("approval.waitForApproval", () => {
  it("sleeps between reads and posts once after approval", async () => {
    const read = vi.fn().mockReturnValueOnce(null).mockReturnValue(["U1"]);
    const { ctx, run } = context(read);
    expect(await run()).toEqual({ channel: "C1", ts: "1.1", approved: true, approvers: ["U1"] });
    expect(ctx.sleep.mock.calls).toEqual([["10s"]]);
    expect(ctx.invoke.mock.calls.map(([task]) => task.name)).toEqual(["slack.openThread", "slack.postMessage"]);
  });

  it("returns the thread for an expired request and sends no approval", async () => {
    const { ctx, run } = context(() => null);
    expect(await run()).toEqual({ channel: "C1", ts: "1.1", approved: false, approvers: [] });
    expect(ctx.sleep).toHaveBeenCalledTimes(360);
    expect(ctx.invoke).toHaveBeenCalledTimes(1);
  });

  it("propagates a failed read without announcing approval", async () => {
    const { ctx, run } = context(() => { throw Error("Slack unavailable"); });
    await expect(run()).rejects.toThrow("Slack unavailable");
    expect(ctx.invoke).toHaveBeenCalledTimes(1);
  });
});
