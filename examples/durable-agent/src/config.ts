/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface AgentInput {
  /** What the agent should accomplish — also the Notion page title / upsert key. */
  goal?: string;
  /** Notion database to record findings into (optional; dry-run when unset). */
  notionDatabaseId?: string;
  /** Title column name of that database. Notion's default is "Name". */
  notionTitleProperty?: string;
  /** Cap on how many ReAct steps the loop takes. Default 10. */
  maxSteps?: number;
  model?: string;
  dryRun?: boolean;
}

export interface AgentConfig {
  goal: string;
  notionDatabaseId?: string;
  notionTitleProperty: string;
  maxSteps: number;
  model?: string;
  dryRun: boolean;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * DRY_RUN defaults to true: the agent runs the full ReAct loop but the
 * recordFinding tool prints to the console instead of writing to Notion unless
 * DRY_RUN is explicitly "false" (and a NOTION_DATABASE_ID is set).
 */
export function loadConfig(
  input: AgentInput = {},
  env: NodeJS.ProcessEnv = process.env,
): AgentConfig {
  const goal = input.goal ?? env.AGENT_GOAL;
  if (!goal) {
    throw new Error(
      "No goal configured. Set AGENT_GOAL or pass { goal } to durableAgent.run.",
    );
  }

  const maxSteps = input.maxSteps ?? numberFromEnv(env.AGENT_MAX_STEPS, 10);

  return {
    goal,
    notionDatabaseId: input.notionDatabaseId ?? env.NOTION_DATABASE_ID,
    notionTitleProperty: input.notionTitleProperty ?? env.NOTION_TITLE_PROPERTY ?? "Name",
    maxSteps,
    model: input.model ?? env.LLM_MODEL,
    dryRun: input.dryRun ?? env.DRY_RUN !== "false",
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}
