import type { ToolBinding } from "@render-lab/tasks-agent";
import { request } from "@render-lab/tasks-http";
import { appendFinding } from "./appendFinding.js";

/** GET a URL and return the first ~4kB of text. Awaits the wrapped http.request task. */
const fetchUrl: ToolBinding = {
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

export function toolsForPage(pageId: string | null): Record<string, ToolBinding> {
  const recordFinding: ToolBinding = {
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
      if (!pageId) {
        console.log(`[recordFinding] (dry-run, no Notion page)\n${String(markdown)}`);
        return "recorded (dry-run, no Notion page)";
      }
      await ctx.run(appendFinding, { pageId, markdown: String(markdown) });
      return "recorded";
    },
  };
  return { fetchUrl, recordFinding };
}
