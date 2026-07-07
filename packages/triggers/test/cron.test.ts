import { describe, expect, it, vi } from "vitest";
import { runCron } from "../src/cron.js";
import type { WorkflowDispatcher } from "../src/dispatch.js";

function fakeDispatcher(): WorkflowDispatcher {
  return {
    start: vi.fn(async () => ({ runId: "run-2" })),
    run: vi.fn(async () => ({ runId: "run-2", status: "completed", results: ["x"], timedOut: false })),
  };
}

describe("runCron", () => {
  it("dispatches async by default and returns the run id", async () => {
    const dispatcher = fakeDispatcher();
    const res = await runCron({ workflowSlug: "wf", task: "triage.runTriage", args: [{}], dispatcher });
    expect(res).toEqual({ runId: "run-2", status: "running" });
    expect(dispatcher.start).toHaveBeenCalledWith("triage.runTriage", [{}]);
    expect(dispatcher.run).not.toHaveBeenCalled();
  });

  it("waits for the result when wait is true", async () => {
    const dispatcher = fakeDispatcher();
    const res = await runCron({ workflowSlug: "wf", task: "t", args: [], dispatcher, wait: true });
    expect(res).toEqual({ runId: "run-2", status: "completed", results: ["x"] });
    expect(dispatcher.run).toHaveBeenCalled();
  });

  it("throws a clear error when the slug is missing", async () => {
    const prev = process.env.WORKFLOW_SLUG;
    delete process.env.WORKFLOW_SLUG;
    try {
      await expect(runCron({ task: "t", dispatcher: fakeDispatcher() })).rejects.toThrow(/WORKFLOW_SLUG/);
    } finally {
      if (prev !== undefined) process.env.WORKFLOW_SLUG = prev;
    }
  });

  it("reads CRON_INPUT from the env when args are not passed", async () => {
    const dispatcher = fakeDispatcher();
    const prev = process.env.CRON_INPUT;
    process.env.CRON_INPUT = '[{"repo":"a/b"}]';
    try {
      await runCron({ workflowSlug: "wf", task: "t", dispatcher });
    } finally {
      if (prev === undefined) delete process.env.CRON_INPUT;
      else process.env.CRON_INPUT = prev;
    }
    expect(dispatcher.start).toHaveBeenCalledWith("t", [{ repo: "a/b" }]);
  });
});
