import { fakeCtx } from "@render-lab/test-utils";
import { step } from "@render-lab/tasks-agent";
import { request } from "@render-lab/tasks-http";
import { upsertPage } from "@render-lab/tasks-notion";
import { TaskRegistry, type TaskContext } from "@renderinc/sdk/workflows";
import { describe, expect, it, vi } from "vitest";
import { run } from "../src/agent.js";
import { appendFinding } from "../src/appendFinding.js";

const fetchAction = { type: "tool", tool: "fetchUrl", args: { url: "https://example.com" } };
const finish = { type: "final", answer: "summary" };
const record = (markdown: string) => ({ type: "tool", tool: "recordFinding", args: { markdown } });

describe("durable-agent composition", () => {
  it("keeps overlapping runs' tool writes on the pages they upserted", async () => {
    async function research(goal: string, pageId: string) {
      const dispatch = vi.fn<TaskContext["run"]>()
        .mockResolvedValueOnce({ id: pageId })
        .mockResolvedValueOnce(fetchAction)
        .mockResolvedValueOnce({ body: "PAGE BODY" })
        .mockResolvedValueOnce(record(goal))
        .mockResolvedValueOnce({ pageId, appended: 1 })
        .mockResolvedValueOnce(finish);
      const result = await run.func(fakeCtx({ run: dispatch }), { goal, dryRun: false, notionDatabaseId: "db" });
      expect(dispatch.mock.calls.map(([task]) => task)).toEqual([
        upsertPage, step, request, step, appendFinding, step,
      ]);
      expect(dispatch).toHaveBeenCalledWith(request, { url: "https://example.com" });
      expect(dispatch).toHaveBeenCalledWith(appendFinding, { pageId, markdown: goal });
      expect(result.pageId).toBe(pageId);
      expect(result.steps.map(action => action.observation)).toEqual(["PAGE BODY", "recorded"]);
      expect(result.answer).toBe("summary");
    }
    await Promise.all([research("first goal", "page-1"), research("second goal", "page-2")]);
  });

  it("leaves Notion untouched for a dry run", async () => {
    const dispatch = vi.fn<TaskContext["run"]>()
      .mockResolvedValueOnce(record("dry-run finding"))
      .mockResolvedValueOnce(finish);
    const result = await run.func(fakeCtx({ run: dispatch }), { goal: "preview", dryRun: true });
    expect(result.pageId).toBeNull();
    expect(result.steps[0]?.observation).toBe("recorded (dry-run, no Notion page)");
    expect(dispatch.mock.calls.map(([task]) => task)).toEqual([step, step]);
  });

  it("disables retries on the parent and the append after an ambiguous Notion response", () => {
    for (const task of [run, appendFinding]) {
      const metadata = TaskRegistry.getInstance().get(task.name);
      expect(metadata?.options?.retry?.max_retries).toBe(0);
    }
  });
});
