// The agent's tools — each is a Render task (ADR-0012). A ToolBinding's `run`
// awaits a *wrapped* task (http.request, notion.appendBlock), so every tool call
// becomes a durable subtask with its own retry + dashboard lineage, and replays
// from the SDK's checkpoint cache when agent.loop re-runs after a mid-loop crash.
//
// Importing this module registers both tools into tasks-agent's module-global
// toolRegistry via registerAgentTool, mirroring how task(...) registers by import.
import { registerAgentTool, type ToolBinding } from "@render-lab/tasks-agent";
import { request } from "@render-lab/tasks-http";
import { appendBlock } from "@render-lab/tasks-notion";

// The Notion page the current run records findings into. The workflow (agent.ts)
// sets this before starting the loop; it stays null in dry-run (no Notion page),
// where recordFinding degrades to console output.
let currentPageId: string | null = null;

/** Point recordFinding at the run's Notion page (or null to log to the console). */
export function setPageId(pageId: string | null): void {
  currentPageId = pageId;
}

/** The Notion page id recordFinding writes to, or null in dry-run. */
export function getPageId(): string | null {
  return currentPageId;
}

/** GET a URL and return the first ~4kB of text. Awaits the wrapped http.request task. */
export const fetchUrl: ToolBinding = {
  spec: {
    name: "fetchUrl",
    description: "GET a URL and return the first ~4kB of text",
    parameters: {
      type: "object",
      properties: { url: { type: "string" } },
      required: ["url"],
    },
  },
  run: async (ctx, { url }) => {
    const res = await ctx.run(request, { url: String(url) });
    return res.body.slice(0, 4000);
  },
};

/** Append a markdown finding to the run's Notion page. Awaits wrapped notion.appendBlock. */
export const recordFinding: ToolBinding = {
  spec: {
    name: "recordFinding",
    description: "append a markdown finding to the research Notion page",
    parameters: {
      type: "object",
      properties: { markdown: { type: "string" } },
      required: ["markdown"],
    },
  },
  run: async (ctx, { markdown }) => {
    const pageId = getPageId();
    if (!pageId) {
      console.log(`\n[recordFinding] (dry-run, no Notion page)\n${String(markdown)}\n`);
      return "recorded (dry-run, no Notion page)";
    }
    await ctx.run(appendBlock, { pageId, markdown: String(markdown) });
    return "recorded";
  },
};

registerAgentTool(fetchUrl);
registerAgentTool(recordFinding);
