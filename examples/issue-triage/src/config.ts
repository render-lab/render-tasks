import type { LabelOption } from "@render-lab/tasks-llm";

/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface TriageInput {
  repo?: string;
  sinceISO?: string;
  labels?: LabelOption[];
  maxLabelsPerIssue?: number;
  maxIssues?: number;
  dryRun?: boolean;
  slackChannel?: string;
  model?: string;
}

export interface TriageConfig {
  repo: string;
  sinceISO?: string;
  labels: LabelOption[];
  maxLabelsPerIssue: number;
  maxIssues: number;
  dryRun: boolean;
  slackChannel: string;
  model?: string;
}

/** Default label taxonomy the classifier chooses from. */
export const DEFAULT_LABELS: LabelOption[] = [
  { name: "bug", description: "A defect or something not working as intended." },
  { name: "enhancement", description: "A feature request or improvement." },
  { name: "documentation", description: "Docs, examples, or clarity issues." },
  { name: "question", description: "A support question or how-to." },
  { name: "needs-triage", description: "Unclear or off-topic; a human should look." },
];

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * DRY_RUN defaults to true: the workflow classifies and posts a digest but does
 * NOT write labels back to GitHub unless DRY_RUN is explicitly "false".
 */
export function loadConfig(
  input: TriageInput = {},
  env: NodeJS.ProcessEnv = process.env,
): TriageConfig {
  const repo = input.repo ?? env.TRIAGE_REPO;
  if (!repo) {
    throw new Error(
      "No repo configured. Set TRIAGE_REPO or pass { repo } to triage.runTriage.",
    );
  }
  return {
    repo,
    sinceISO: input.sinceISO ?? env.TRIAGE_SINCE,
    labels: input.labels ?? DEFAULT_LABELS,
    maxLabelsPerIssue: input.maxLabelsPerIssue ?? numberFromEnv(env.TRIAGE_MAX_LABELS, 3),
    maxIssues: input.maxIssues ?? numberFromEnv(env.TRIAGE_MAX_ISSUES, 20),
    dryRun: input.dryRun ?? env.DRY_RUN !== "false",
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#triage",
    model: input.model ?? env.LLM_MODEL,
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}
