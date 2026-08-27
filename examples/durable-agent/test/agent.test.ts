import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { loopImpl } from "@render-lab/tasks-agent";
import { requestImpl } from "@render-lab/tasks-http";
import { appendBlockImpl } from "@render-lab/tasks-notion";

// Tier 1 (ADR-0010): hermetic composition test — no secrets, no network. It wires
// the real loopImpl with a scripted fake `step` and REAL tool bindings whose `run`
// calls the task IMPLS with faked ports (a fake `fetch`, a fake NotionPort). This
// exercises the same composition the workflow runs while staying deterministic.
describe("durable-agent composition", () => {
  it("fetches a URL then records a finding to Notion, then finishes", async () => {
    const fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      headers: new Map([["content-type", "text/plain"]]),
      text: async () => "PAGE BODY",
    }));
    // appendBlockImpl calls deps.notion.appendChildren(pageId, blocks) — see
    // packages/tasks-notion/src/client.ts (NotionPort). Fake that exact method.
    const notion = { appendChildren: vi.fn(async () => 1) };

    const tools = {
      fetchUrl: {
        spec: { name: "fetchUrl", description: "", parameters: {} },
        run: async (_ctx: any, { url }: any) =>
          (await requestImpl(fakeCtx(), { url }, { http: { fetch } } as any)).body,
      },
      recordFinding: {
        spec: { name: "recordFinding", description: "", parameters: {} },
        run: async (_ctx: any, { markdown }: any) => {
          await appendBlockImpl(fakeCtx(), { pageId: "pg_1", markdown }, { notion } as any);
          return "recorded";
        },
      },
    };

    const step = vi
      .fn()
      .mockResolvedValueOnce({
        type: "tool",
        tool: "fetchUrl",
        args: { url: "https://x" },
        model: "m",
      })
      .mockResolvedValueOnce({
        type: "tool",
        tool: "recordFinding",
        args: { markdown: "# finding\nPAGE BODY" },
        model: "m",
      })
      .mockResolvedValueOnce({ type: "final", answer: "summary", model: "m" });

    const res = await loopImpl(fakeCtx(), { goal: "research x", maxSteps: 5 }, { step, tools } as any);

    expect(res.answer).toBe("summary");
    expect(res.stoppedReason).toBe("final");
    expect(fetch).toHaveBeenCalled();
    expect(notion.appendChildren).toHaveBeenCalled();
    expect(res.steps[0]).toMatchObject({ tool: "fetchUrl", observation: "PAGE BODY" });
    expect(res.steps[1]).toMatchObject({ tool: "recordFinding", observation: "recorded" });
  });
});
