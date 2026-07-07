import { describe, expect, it, vi } from "vitest";
import { renderDispatcher } from "../src/dispatch.js";
import type { Render } from "@renderinc/sdk";

function fakeClient(get: () => Promise<{ status: string; results?: unknown }>) {
  let signal: AbortSignal | undefined;
  const startTask = vi.fn(async (_slug: string, _args: unknown[], sig?: AbortSignal) => {
    signal = sig;
    return { taskRunId: "run-9", get };
  });
  return {
    client: { workflows: { startTask } } as unknown as Render,
    startTask,
    getSignal: () => signal,
  };
}

describe("renderDispatcher", () => {
  it("start returns the run id and prefixes the task with the workflow slug", async () => {
    const { client, startTask } = fakeClient(async () => ({ status: "completed" }));
    const d = renderDispatcher({ slug: "wf", client });
    expect(await d.start("ping", [1])).toEqual({ runId: "run-9" });
    expect(startTask).toHaveBeenCalledWith("wf/ping", [1]);
  });

  it("run returns the result when it finishes before the timeout", async () => {
    const { client } = fakeClient(async () => ({ status: "completed", results: ["ok"] }));
    const d = renderDispatcher({ slug: "wf", client });
    expect(await d.run("ping", [], 1000)).toEqual({
      runId: "run-9",
      status: "completed",
      results: ["ok"],
      timedOut: false,
    });
  });

  it("run reports timedOut and aborts the SSE stream when the run does not finish in time", async () => {
    const { client, getSignal } = fakeClient(() => new Promise(() => {})); // never resolves
    const d = renderDispatcher({ slug: "wf", client });
    expect(await d.run("ping", [], 10)).toEqual({
      runId: "run-9",
      status: "running",
      timedOut: true,
    });
    // The abort signal was passed to startTask and fired on timeout — this is
    // what closes the SDK's EventSource so the connection/process doesn't leak.
    expect(getSignal()?.aborted).toBe(true);
  });
});
