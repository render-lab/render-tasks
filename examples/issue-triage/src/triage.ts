import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { classify, summarize } from "@render-lab/tasks-llm";
import { listNewIssues, applyLabels } from "@render-lab/tasks-github";
import { postMessage } from "@render-lab/tasks-slack";
import { loadConfig, type TriageInput } from "./config.js";

export interface TriageSummary {
  repo: string;
  issuesProcessed: number;
  dryRun: boolean;
  labelsApplied: number;
  digestDelivered: boolean;
  perIssue: Array<{ number: number; title: string; labels: string[] }>;
}

/**
 * triage.runTriage — the demo workflow. ~40 lines of glue composing three task
 * packages; every `await` on a package task is a durable chained run on its own
 * instance, with that package's retry policy, visible in the dashboard.
 */
export const runTriage = task(
  { name: "triage.runTriage" },
  async function runTriage(ctx: TaskContext, input: TriageInput = {}): Promise<TriageSummary> {
    const cfg = loadConfig(input);

    // 1) Chained run: pull open issues from GitHub.
    const issues = await ctx.run(listNewIssues, {
      repo: cfg.repo,
      sinceISO: cfg.sinceISO,
      limit: cfg.maxIssues,
    });

    if (issues.length === 0) {
      const { delivered } = await ctx.run(postMessage, {
        text: `No new issues to triage in ${cfg.repo}.`,
        channel: cfg.slackChannel,
      });
      return {
        repo: cfg.repo,
        issuesProcessed: 0,
        dryRun: cfg.dryRun,
        labelsApplied: 0,
        digestDelivered: delivered,
        perIssue: [],
      };
    }

    // 2) Fan-out: classify every issue in parallel — one chained run each.
    const classifications = await Promise.all(
      issues.map((issue) =>
        ctx.run(classify, {
          text: `${issue.title}\n\n${issue.body}`,
          labels: cfg.labels,
          maxLabels: cfg.maxLabelsPerIssue,
          model: cfg.model,
        }),
      ),
    );

    const perIssue = issues.map((issue, i) => ({
      number: issue.number,
      title: issue.title,
      labels: classifications[i]!.labels,
    }));

    // 3) Apply labels in parallel — unless this is a dry run (the default).
    //    Dry-run lives here in the caller, not in github.applyLabels.
    if (!cfg.dryRun) {
      await Promise.all(
        perIssue
          .filter((item) => item.labels.length > 0)
          .map((item) =>
            ctx.run(applyLabels, {
              repo: cfg.repo,
              issueNumber: item.number,
              labels: item.labels,
            }),
          ),
      );
    }
    const labelsApplied = cfg.dryRun
      ? 0
      : perIssue.reduce((n, item) => n + item.labels.length, 0);

    // 4) Summarize the triage into a digest, then post it to Slack.
    const digestInput = perIssue
      .map((it) => `#${it.number} ${it.title} -> [${it.labels.join(", ") || "unlabeled"}]`)
      .join("\n");
    const { summary } = await ctx.run(summarize, {
      text: digestInput,
      instructions: `Write a short triage digest for ${cfg.repo}. Group by theme and call out anything urgent.`,
      maxWords: 150,
      model: cfg.model,
    });

    const issueLabel = `${issues.length} issue${issues.length === 1 ? "" : "s"}`;
    const { delivered } = await ctx.run(postMessage, {
      text: `Issue triage - ${cfg.repo} (${issueLabel}${cfg.dryRun ? ", dry-run" : ""})`,
      title: "Issue triage",
      context: [
        `Repo: ${cfg.repo}`,
        `Issues: ${issues.length}`,
        `Mode: ${cfg.dryRun ? "dry-run" : "live"}`,
      ],
      markdown: summary,
      channel: cfg.slackChannel,
    });

    return {
      repo: cfg.repo,
      issuesProcessed: issues.length,
      dryRun: cfg.dryRun,
      labelsApplied,
      digestDelivered: delivered,
      perIssue,
    };
  },
);
