import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { classify } from "@render-lab/tasks-llm";
import { createIssue, type IssueRef } from "@render-lab/tasks-linear";
import { postMessage } from "@render-lab/tasks-slack";
import { loadConfig, priorityFor, type ErrorInput } from "./config.js";

export interface ErrorTriageSummary {
  classified: { labels: string[]; reasoning?: string; model: string };
  issue: IssueRef;
  alerted: boolean;
}

/** First line of the error, trimmed — used as the issue title's tail. */
function firstLine(text: string): string {
  const line = text.split("\n").find((l) => l.trim().length > 0) ?? text;
  const trimmed = line.trim();
  return trimmed.length > 120 ? `${trimmed.slice(0, 117)}...` : trimmed;
}

/**
 * errorToLinear.run — the demo workflow. A handful of `await`s composing three
 * task packages: classify the error, file a Linear issue routed by category, then
 * alert Slack with a link. tasks-llm is reused verbatim (its third composed use),
 * demonstrating the stdlib payoff: no LLM glue lives here.
 */
export const run = task(
  { name: "errorToLinear.run" },
  async function run(ctx: TaskContext, input: ErrorInput = {}): Promise<ErrorTriageSummary> {
    const cfg = loadConfig(input);

    // 1) Chained run: classify the error text against the category taxonomy.
    const classified = await ctx.run(classify, {
      text: cfg.errorText,
      labels: cfg.labels,
      maxLabels: cfg.maxLabels,
      model: cfg.model,
    });

    // 2) Chained run: file a Linear issue in the configured team, priority routed
    //    by category. Category names go in the title/body (Linear label *ids* are
    //    not names, so we don't guess labelIds here).
    const categories = classified.labels.length ? classified.labels.join(", ") : "uncategorized";
    const title = `[${categories}] ${firstLine(cfg.errorText)}`;
    const description = [
      cfg.service ? `**Service:** ${cfg.service}` : undefined,
      `**Categories:** ${categories}`,
      classified.reasoning ? `**Why:** ${classified.reasoning}` : undefined,
      "",
      "```",
      cfg.errorText,
      "```",
    ]
      .filter((l): l is string => l !== undefined)
      .join("\n");

    const issue = await ctx.run(createIssue, {
      teamId: cfg.teamId,
      title,
      description,
      priority: priorityFor(classified.labels),
    });

    // 3) Chained run: post a Slack alert linking the new issue.
    const { delivered } = await ctx.run(postMessage, {
      text: `New Linear issue ${issue.identifier}: ${issue.title}`,
      title: "Error triaged to Linear",
      context: [
        cfg.service ? `Service: ${cfg.service}` : `Team: ${cfg.teamId}`,
        `Categories: ${categories}`,
      ],
      markdown: `<${issue.url}|${issue.identifier}> — ${issue.title}`,
      channel: cfg.slackChannel,
    });

    return {
      classified: {
        labels: classified.labels,
        reasoning: classified.reasoning,
        model: classified.model,
      },
      issue,
      alerted: delivered,
    };
  },
);
