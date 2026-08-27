import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { listNewErrors } from "@render-lab/tasks-sentry";
import { classify } from "@render-lab/tasks-llm";
import { createIssue } from "@render-lab/tasks-jira";
import { trigger } from "@render-lab/tasks-pagerduty";
import type { Severity } from "@render-lab/tasks-pagerduty";
import { postMessage as discordPost } from "@render-lab/tasks-discord";
import { postMessage as slackPost } from "@render-lab/tasks-slack";
import { loadConfig, severityFor, shouldPage, type IncidentInput } from "./config.js";

/** Per-error outcome: the filed Jira issue plus its routed severity/page status. */
export interface IncidentIssue {
  shortId: string;
  severity: Severity;
  key: string;
  url: string;
  paged: boolean;
}

export interface IncidentRunResult {
  /** Errors pulled from Sentry this run. */
  errors: number;
  /** Jira issues filed (one per error). */
  issuesCreated: number;
  /** Errors that opened a PagerDuty incident. */
  paged: number;
  /** true if the Slack digest was delivered (false if it fell back to console). */
  alerted: boolean;
  /** Per-error detail (Jira key, severity, page status). */
  details: IncidentIssue[];
}

/**
 * incident.run — the demo workflow. A handful of `await`s composing six task
 * packages: pull errors from Sentry, classify each one's severity, file a Jira
 * issue routed by severity, page PagerDuty for critical/error, then post one
 * digest to both Discord and Slack. tasks-llm is reused verbatim — no LLM glue
 * lives here. Every `await` on a package task is a durable chained run with that
 * package's own retry policy, visible in the dashboard.
 */
export const run = task(
  { name: "incident.run" },
  async function run(ctx: TaskContext, input: IncidentInput = {}): Promise<IncidentRunResult> {
    const cfg = loadConfig(input);

    // 1) Chained run: pull recent errors from Sentry.
    const errors = await ctx.run(listNewErrors, {
      project: cfg.project,
      query: cfg.query,
      limit: cfg.maxErrors,
    });

    if (errors.length === 0) {
      const digest = `No new Sentry errors in ${cfg.project}.`;
      const [{ delivered }] = await Promise.all([
        ctx.run(slackPost, { text: digest, channel: cfg.slackChannel }),
        ctx.run(discordPost, { channelId: cfg.discordChannel, content: digest }),
      ]);
      return { errors: 0, issuesCreated: 0, paged: 0, alerted: delivered, details: [] };
    }

    // 2) Fan-out: classify each error's severity in parallel — one chained run each.
    const classifications = await Promise.all(
      errors.map((e) =>
        ctx.run(classify, {
          text: `${e.title}\nCulprit: ${e.culprit}\nLevel: ${e.level}  Events: ${e.count}`,
          labels: cfg.labels,
          maxLabels: 1,
          model: cfg.model,
        }),
      ),
    );

    // 3) File a Jira issue per error; page PagerDuty for critical/error severities.
    //    The Sentry shortId is the PagerDuty dedup key, so re-runs of the same
    //    error correlate onto one incident instead of paging again.
    const details = await Promise.all(
      errors.map(async (e, i): Promise<IncidentIssue> => {
        const severity = severityFor(classifications[i]!.labels);
        const summary = `[${severity}] ${e.title}`;
        const description = [
          `**Sentry:** ${e.permalink}`,
          `**Culprit:** ${e.culprit}`,
          `**Level:** ${e.level}  **Events:** ${e.count}`,
          `**Severity:** ${severity}`,
        ].join("\n");

        const issue = await ctx.run(createIssue, {
          projectKey: cfg.jiraProjectKey,
          summary,
          description,
        });

        let paged = false;
        if (shouldPage(severity)) {
          await ctx.run(trigger, {
            summary,
            source: cfg.source,
            severity,
            dedupKey: e.shortId,
          });
          paged = true;
        }

        return { shortId: e.shortId, severity, key: issue.key, url: issue.url, paged };
      }),
    );

    const pagedCount = details.filter((d) => d.paged).length;

    // 4) Post one digest to both Discord and Slack.
    const lines = details.map(
      (d) => `- ${d.key} (${d.severity}${d.paged ? ", paged" : ""}) ${d.url}`,
    );
    const digest = `Incident digest for ${cfg.project}\n${lines.join("\n")}`;
    const [{ delivered }] = await Promise.all([
      ctx.run(slackPost, {
        text: `Sentry incidents - ${cfg.project} (${details.length})`,
        title: "Incident response",
        context: [
          `Project: ${cfg.project}`,
          `Issues: ${details.length}`,
          `Paged: ${pagedCount}`,
        ],
        markdown: lines.join("\n"),
        channel: cfg.slackChannel,
      }),
      ctx.run(discordPost, { channelId: cfg.discordChannel, content: digest }),
    ]);

    return {
      errors: errors.length,
      issuesCreated: details.length,
      paged: pagedCount,
      alerted: delivered,
      details,
    };
  },
);
