import type { LabelOption } from "@render-lab/tasks-llm";
import type { Severity } from "@render-lab/tasks-pagerduty";

/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface IncidentInput {
  /** Sentry project slug to pull errors from. */
  project?: string;
  /** Sentry search query, e.g. "is:unresolved". */
  query?: string;
  /** Max errors to triage in one run. */
  maxErrors?: number;
  /** Severity taxonomy the classifier chooses from. */
  labels?: LabelOption[];
  /** Jira project key issues are filed under (e.g. "OPS"). */
  jiraProjectKey?: string;
  /** Discord channel id the digest is posted to. */
  discordChannel?: string;
  /** Informational channel label echoed in the Slack digest. */
  slackChannel?: string;
  /** Provider-prefixed model id override, e.g. "anthropic/claude-opus-4-8". */
  model?: string;
  /** PagerDuty event `source` (the affected system). */
  source?: string;
}

export interface IncidentConfig {
  project: string;
  query?: string;
  maxErrors: number;
  labels: LabelOption[];
  jiraProjectKey: string;
  discordChannel: string;
  slackChannel: string;
  model?: string;
  source: string;
}

/**
 * Default severity taxonomy the classifier chooses from. The chosen name maps
 * directly to a PagerDuty Events v2 severity, and `critical`/`error` page.
 */
export const DEFAULT_LABELS: LabelOption[] = [
  { name: "critical", description: "Complete outage or data loss; page on-call immediately." },
  { name: "error", description: "A real failure affecting users; needs prompt attention." },
  { name: "warning", description: "Degraded behavior or elevated errors; not yet user-blocking." },
  { name: "info", description: "Noise, expected errors, or low-signal events; no action needed." },
];

/** Severities, highest first — used to collapse a label set to one severity. */
const SEVERITY_ORDER: Severity[] = ["critical", "error", "warning", "info"];

/**
 * Collapse the classifier's label set to a single PagerDuty severity: the
 * highest-severity recognized label wins. Falls back to "warning" when the model
 * returns nothing recognizable (so an unclassified error still gets an issue).
 */
export function severityFor(labels: string[]): Severity {
  for (const s of SEVERITY_ORDER) {
    if (labels.includes(s)) return s;
  }
  return "warning";
}

/** Whether a severity is page-worthy (opens a PagerDuty incident). */
export function shouldPage(severity: Severity): boolean {
  return severity === "critical" || severity === "error";
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 * `project`, `jiraProjectKey`, and `discordChannel` are required — pass them per
 * run, or set INCIDENT_PROJECT / JIRA_PROJECT_KEY / DISCORD_CHANNEL_ID.
 */
export function loadConfig(
  input: IncidentInput = {},
  env: NodeJS.ProcessEnv = process.env,
): IncidentConfig {
  const project = input.project ?? env.INCIDENT_PROJECT;
  if (!project) {
    throw new Error(
      "No Sentry project configured. Set INCIDENT_PROJECT or pass { project } to incident.run.",
    );
  }
  const jiraProjectKey = input.jiraProjectKey ?? env.JIRA_PROJECT_KEY;
  if (!jiraProjectKey) {
    throw new Error(
      "No Jira project configured. Set JIRA_PROJECT_KEY or pass { jiraProjectKey } to incident.run.",
    );
  }
  const discordChannel = input.discordChannel ?? env.DISCORD_CHANNEL_ID;
  if (!discordChannel) {
    throw new Error(
      "No Discord channel configured. Set DISCORD_CHANNEL_ID or pass { discordChannel } to incident.run.",
    );
  }
  return {
    project,
    query: input.query ?? env.INCIDENT_QUERY,
    maxErrors: input.maxErrors ?? numberFromEnv(env.INCIDENT_MAX_ERRORS, 10),
    labels: input.labels ?? DEFAULT_LABELS,
    jiraProjectKey,
    discordChannel,
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#incidents",
    model: input.model ?? env.LLM_MODEL,
    source: input.source ?? env.INCIDENT_SOURCE ?? "sentry",
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}
