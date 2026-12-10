import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { loopImpl, step, type LoopResult } from "@render-lab/tasks-agent";
import { upsertPage } from "@render-lab/tasks-notion";
import { loadConfig, type AgentInput } from "./config.js";
import { toolsForPage } from "./tools.js";

const SYSTEM =
  "You are a durable research agent. Use fetchUrl to read sources and " +
  "recordFinding to save concrete findings (as markdown) to Notion as you go. " +
  "When you have gathered enough, return a final answer summarizing what you found.";

export interface AgentRunResult extends LoopResult {
  /** The Notion page findings were written to, or null in dry-run. */
  pageId: string | null;
}

export const run = task(
  { name: "durableAgent.run", retry: { maxRetries: 0, waitDurationMs: 0 } },
  async function run(ctx: TaskContext, input: AgentInput = {}): Promise<AgentRunResult> {
    const cfg = loadConfig(input);

    // Ensure a Notion target page exists (idempotent upsert by title). In
    //    dry-run / when no database is configured, recordFinding logs instead.
    let pageId: string | null = null;
    if (!cfg.dryRun && cfg.notionDatabaseId) {
      const page = await ctx.run(upsertPage, {
        databaseId: cfg.notionDatabaseId,
        title: `Agent: ${cfg.goal}`,
        titleProperty: cfg.notionTitleProperty,
        markdown: `# Agent run\n\nGoal: ${cfg.goal}`,
      });
      pageId = page.id;
    }

    const result = await loopImpl(
      ctx,
      { goal: cfg.goal, maxSteps: cfg.maxSteps, system: SYSTEM, model: cfg.model },
      {
        step: input => ctx.run(step, input),
        tools: toolsForPage(pageId),
      },
    );

    return { ...result, pageId };
  },
);
