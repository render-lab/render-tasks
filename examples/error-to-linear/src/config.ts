import type { LabelOption } from "@render-lab/tasks-llm";

/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface ErrorInput {
  /** Raw error message / stack trace to triage. */
  errorText?: string;
  /** Optional originating service name, used for context in the issue + alert. */
  service?: string;
  /** Linear team the issue is filed into. */
  teamId?: string;
  /** Category taxonomy the classifier chooses from. */
  labels?: LabelOption[];
  /** Max categories to attach. */
  maxLabels?: number;
  /** Provider-prefixed model id override, e.g. "anthropic/claude-opus-4-8". */
  model?: string;
  /** Informational channel label echoed in the Slack alert. */
  slackChannel?: string;
}

export interface ErrorConfig {
  errorText: string;
  service?: string;
  teamId: string;
  labels: LabelOption[];
  maxLabels: number;
  model?: string;
  slackChannel: string;
}

/** Default error-category taxonomy the classifier chooses from. */
export const DEFAULT_LABELS: LabelOption[] = [
  { name: "crash", description: "An unhandled exception, panic, or hard failure." },
  { name: "performance", description: "Slowness, timeouts, or resource exhaustion." },
  { name: "data-loss", description: "Corruption, dropped writes, or lost records." },
  { name: "security", description: "A vulnerability, auth failure, or leak." },
  { name: "regression", description: "Something that used to work and now doesn't." },
  { name: "ui", description: "A visual or front-end defect." },
  { name: "other", description: "Doesn't fit the categories above." },
];

/**
 * Map the chosen categories to a Linear priority
 * (1 = urgent, 2 = high, 3 = medium, 4 = low, 0 = none).
 * Highest-severity category wins.
 */
export function priorityFor(labels: string[]): 0 | 1 | 2 | 3 | 4 {
  if (labels.includes("security") || labels.includes("data-loss")) return 1;
  if (labels.includes("crash")) return 2;
  if (labels.includes("performance") || labels.includes("regression")) return 3;
  if (labels.length > 0) return 4;
  return 0;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 * `errorText` and `teamId` are required — pass them per run, or set ERROR_TEXT /
 * LINEAR_TEAM_ID (handy for a cron-triggered demo).
 */
export function loadConfig(
  input: ErrorInput = {},
  env: NodeJS.ProcessEnv = process.env,
): ErrorConfig {
  const errorText = input.errorText ?? env.ERROR_TEXT;
  if (!errorText) {
    throw new Error(
      "No error text configured. Set ERROR_TEXT or pass { errorText } to errorToLinear.run.",
    );
  }
  const teamId = input.teamId ?? env.LINEAR_TEAM_ID;
  if (!teamId) {
    throw new Error(
      "No Linear team configured. Set LINEAR_TEAM_ID or pass { teamId } to errorToLinear.run.",
    );
  }
  return {
    errorText,
    service: input.service ?? env.ERROR_SERVICE,
    teamId,
    labels: input.labels ?? DEFAULT_LABELS,
    maxLabels: input.maxLabels ?? numberFromEnv(env.ERROR_MAX_LABELS, 2),
    model: input.model ?? env.LLM_MODEL,
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#alerts",
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}
