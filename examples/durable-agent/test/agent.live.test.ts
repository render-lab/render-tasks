import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { loopImpl, stepImpl } from "@render-lab/tasks-agent";
import { requestImpl } from "@render-lab/tasks-http";
import { appendBlockImpl, upsertPageImpl } from "@render-lab/tasks-notion";

// Tier 2 live integration test (ADR-0010): opt-in, hits the real model + Notion.
// Runs ONLY when RUN_LIVE=1 and never gates `pnpm -r test`. It composes the same
// impls the workflow does, using their real default deps: stepImpl drives the
// ReAct decision with a real LLM (ANTHROPIC_API_KEY / LLM_MODEL), and the tool
// bindings call http.request + notion.appendBlock against a real scratch page.
//
// Required env: ANTHROPIC_API_KEY, NOTION_TOKEN, NOTION_DATABASE_ID (a scratch
// database). Optional: LLM_MODEL, AGENT_GOAL, AGENT_MAX_STEPS, NOTION_TITLE_PROPERTY.
describe.skipIf(!process.env.RUN_LIVE)("durable-agent (live)", () => {
  it(
    "runs the real ReAct loop against a real model and writes to Notion",
    async () => {
      const databaseId = process.env.NOTION_DATABASE_ID;
      if (!databaseId) {
        throw new Error("Set NOTION_DATABASE_ID to a scratch Notion database.");
      }

      const page = await upsertPageImpl(fakeCtx(), {
        databaseId,
        title: `Agent live test ${new Date().toISOString()}`,
        titleProperty: process.env.NOTION_TITLE_PROPERTY ?? "Name",
        markdown: "# Agent live test",
      });

      const tools = {
        fetchUrl: {
          spec: {
            name: "fetchUrl",
            description: "GET a URL and return the first ~4kB of text",
            parameters: {
              type: "object",
              properties: { url: { type: "string" } },
              required: ["url"],
            },
          },
          run: async ({ url }: any) =>
            (await requestImpl(fakeCtx(), { url: String(url) })).body.slice(0, 4000),
        },
        recordFinding: {
          spec: {
            name: "recordFinding",
            description: "append a markdown finding to the research Notion page",
            parameters: {
              type: "object",
              properties: { markdown: { type: "string" } },
              required: ["markdown"],
            },
          },
          run: async ({ markdown }: any) => {
            await appendBlockImpl(fakeCtx(), { pageId: page.id, markdown: String(markdown) });
            return "recorded";
          },
        },
      };

      const res = await loopImpl(
        fakeCtx(),
        {
          goal:
            process.env.AGENT_GOAL ??
            "Fetch https://example.com, record one finding about what the page says, then finish.",
          toolNames: ["fetchUrl", "recordFinding"],
          maxSteps: Number(process.env.AGENT_MAX_STEPS ?? 6),
          model: process.env.LLM_MODEL,
        },
        { step: (input) => stepImpl(fakeCtx(), input), tools },
      );

      expect(["final", "maxSteps"]).toContain(res.stoppedReason);
      expect(res.stepCount).toBeGreaterThan(0);
    },
    120_000,
  );
});
