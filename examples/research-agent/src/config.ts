/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface ResearchInput {
  topic?: string;
  maxSources?: number;
  maxSourceChars?: number;
  model?: string;
  notionDatabaseId?: string;
  notionTitleProperty?: string;
  dryRun?: boolean;
}

export interface ResearchConfig {
  topic: string;
  maxSources: number;
  maxSourceChars: number;
  model?: string;
  notionDatabaseId?: string;
  notionTitleProperty: string;
  dryRun: boolean;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * DRY_RUN defaults to true: the workflow discovers, scrapes, summarizes, and
 * synthesizes a report but does NOT write it to Notion unless DRY_RUN is
 * explicitly "false".
 *
 * `maxSources` and `maxSourceChars` are clamped so a caller cannot blow past the
 * Render Workflows 4 MB payload cap: a page of source Markdown is bounded by
 * maxSources * maxSourceChars.
 */
export function loadConfig(
  input: ResearchInput = {},
  env: NodeJS.ProcessEnv = process.env,
): ResearchConfig {
  const topic = input.topic ?? env.RESEARCH_TOPIC;
  if (!topic) {
    throw new Error(
      "No topic configured. Set RESEARCH_TOPIC or pass { topic } to research.run.",
    );
  }
  return {
    topic,
    maxSources: clamp(
      input.maxSources ?? numberFromEnv(env.RESEARCH_MAX_SOURCES, 8),
      1,
      25,
    ),
    maxSourceChars: clamp(
      input.maxSourceChars ?? numberFromEnv(env.RESEARCH_MAX_SOURCE_CHARS, 8_000),
      1_000,
      50_000,
    ),
    model: input.model ?? env.LLM_MODEL,
    notionDatabaseId: input.notionDatabaseId ?? env.NOTION_DATABASE_ID,
    notionTitleProperty:
      input.notionTitleProperty ?? env.NOTION_TITLE_PROPERTY ?? "Name",
    dryRun: input.dryRun ?? env.DRY_RUN !== "false",
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
