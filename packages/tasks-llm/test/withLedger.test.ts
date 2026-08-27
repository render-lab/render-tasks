import { describe, expect, it } from "vitest";
import type { TaskContext, TaskDefinition } from "@renderinc/sdk/workflows";

import { withLedger } from "../src/withLedger.js";
import { classify } from "../src/classify.js";

/**
 * A context that records what was dispatched instead of running it.
 *
 * withLedger dispatches through ctx.run, so the behaviour worth asserting is
 * which task definition it targets and what input it curried - not a return
 * value. Recording the dispatch also removes the need to mock the task module.
 */
function recordingCtx() {
  const calls: Array<{ task: unknown; args: unknown[] }> = [];
  const ctx: TaskContext = {
    run: async <TArgs extends unknown[], TResult>(
      task: TaskDefinition<TArgs, TResult>,
      ...args: TArgs
    ): Promise<TResult> => {
      calls.push({ task, args });
      return undefined as TResult;
    },
  };
  return { ctx, calls };
}

describe("withLedger", () => {
  it("accepts a bare string id", () => {
    const { ctx } = recordingCtx();
    expect(withLedger(ctx, "L1").ledgerId).toBe("L1");
  });

  it("accepts a CostLedger handle", () => {
    const { ctx } = recordingCtx();
    expect(withLedger(ctx, { ledgerId: "L2" }).ledgerId).toBe("L2");
  });

  it("curries the ledger into task inputs and passes everything else through", async () => {
    const { ctx, calls } = recordingCtx();
    const $llm = withLedger(ctx, "L1");

    await $llm.classify({ text: "t", labels: [{ name: "bug" }] });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.task).toBe(classify);
    expect(calls[0]!.args[0]).toEqual({
      text: "t",
      labels: [{ name: "bug" }],
      ledger: "L1",
    });
  });

  it("dispatches each bound method as its own chained run", async () => {
    const { ctx, calls } = recordingCtx();
    const $llm = withLedger(ctx, "L9");

    await $llm.summarize({ text: "a" });
    await $llm.complete({ prompt: "b" });

    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect((c.args[0] as { ledger?: string }).ledger).toBe("L9");
    }
  });
});
