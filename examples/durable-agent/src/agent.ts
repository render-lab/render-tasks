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
 * tool). agent.loop is the moat: each step decision and each tool call is a
 * durable subtask, so a crash mid-loop replays completed subtasks (steps + tool
 * calls) from checkpoint on restart and fast-forwards to where it left off.
 */
export const run = task(
  { name: "durableAgent.run" },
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
