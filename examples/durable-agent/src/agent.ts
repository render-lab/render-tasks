import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { loop, type LoopResult } from "@render-lab/tasks-agent";
import { upsertPage } from "@render-lab/tasks-notion";
import { loadConfig, type AgentInput } from "./config.js";
import { setPageId } from "./tools.js";

// Importing ./tools registers the fetchUrl + recordFinding ToolBindings; the loop
// dispatches them by name. setPageId points recordFinding at this run's page.

const SYSTEM =
  "You are a durable research agent. Use fetchUrl to read sources and " +
  "recordFinding to save concrete findings (as markdown) to Notion as you go. " +
  "When you have gathered enough, return a final answer summarizing what you found.";

export interface AgentRunResult extends LoopResult {
  /** The Notion page findings were written to, or null in dry-run. */
  pageId: string | null;
}

/**
 * durableAgent.run — the flagship demo. It composes @render-lab/tasks-agent
 * (agent.loop) with tasks-http (fetchUrl tool) and tasks-notion (recordFinding
 * tool). Each child has its own retry policy. A caller starting a second run
 * can repeat a tool write.
 */
export const run = task(
  { name: "durableAgent.run", retry: { maxRetries: 0, waitDurationMs: 0 } },
  async function run(ctx: TaskContext, input: AgentInput = {}): Promise<AgentRunResult> {
    const cfg = loadConfig(input);

    // 1) Ensure a Notion target page exists (idempotent upsert by title). In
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
    setPageId(pageId);

    // 2) Drive the durable ReAct loop over the two registered tools.
    const result = await ctx.run(loop, {
      goal: cfg.goal,
      toolNames: ["fetchUrl", "recordFinding"],
      maxSteps: cfg.maxSteps,
      system: SYSTEM,
      model: cfg.model,
    });

    return { ...result, pageId };
  },
);
