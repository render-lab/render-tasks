/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface MergeTrainInput {
  /** GitLab project path (`group/name`) or numeric id to merge MRs in. */
  project?: string;
  /** Target a single MR by its project-scoped iid; omit to sweep all opened MRs. */
  mrIid?: number;
  /** Only consider MRs carrying this label (client-side filter). */
  label?: string;
  /** Informational channel label echoed in the Slack notification. */
  slackChannel?: string;
  /** Lock TTL in seconds — how long a merge attempt holds an MR's lock. */
  lockTtlSeconds?: number;
}

export interface MergeTrainConfig {
  project: string;
  mrIid?: number;
  label?: string;
  slackChannel: string;
  lockTtlSeconds: number;
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 * `project` is required — pass it per run, or set MERGE_PROJECT. `GITLAB_TOKEN`
 * / `GITLAB_URL` are read lazily by tasks-gitlab, `REDIS_URL` by tasks-render-kv,
 * `SLACK_WEBHOOK_URL` by tasks-slack (unset => the notice prints to console).
 */
export function loadConfig(
  input: MergeTrainInput = {},
  env: NodeJS.ProcessEnv = process.env,
): MergeTrainConfig {
  const project = input.project ?? env.MERGE_PROJECT;
  if (!project) {
    throw new Error(
      "No GitLab project configured. Set MERGE_PROJECT or pass { project } to mergeTrain.run.",
    );
  }
  return {
    project,
    mrIid: input.mrIid ?? numberFromEnvOptional(env.MERGE_MR_IID),
    label: input.label ?? env.MERGE_LABEL,
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#merges",
    lockTtlSeconds: input.lockTtlSeconds ?? numberFromEnv(env.MERGE_LOCK_TTL, 300),
  };
}

function numberFromEnvOptional(value: string | undefined): number | undefined {
  if (value === undefined || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}
