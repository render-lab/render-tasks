import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/agent.js";

// Opt in with RUN_LIVE=1, model credentials and a scratch Notion database.
describe.skipIf(!process.env.RUN_LIVE)("durable-agent (live)", () => {
  it("runs the example with real model, HTTP, and Notion clients", async () => {
    const notionDatabaseId = process.env.NOTION_DATABASE_ID;
    if (!notionDatabaseId) throw new Error("Set NOTION_DATABASE_ID to a scratch Notion database.");
    const goal = process.env.AGENT_GOAL ??
      "Fetch https://example.com, record one finding about the page, then finish.";
    const result = await run.func(localCtx(), { goal, notionDatabaseId, dryRun: false });
    expect(result.pageId).toBeTruthy();
    expect(result.steps.some(step => step.tool === "recordFinding" && step.observation === "recorded")).toBe(true);
  }, 120_000);
});
