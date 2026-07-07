/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface ResearchInput {
  /** What we're researching — also the page title / upsert match key. */
  topic?: string;
  /** Source URLs to read. */
  urls?: string[];
  /** Notion database to write the report into (optional). */
  notionDatabaseId?: string;
  /** Title column name of that database. Notion's default is "Name". */
  notionTitleProperty?: string;
  /** Cap on how many URLs to read. Default 8. */
  maxSources?: number;
  model?: string;
  dryRun?: boolean;
}

export interface ResearchConfig {
  topic: string;
  urls: string[];
  notionDatabaseId?: string;
  notionTitleProperty: string;
  maxSources: number;
  model?: string;
  dryRun: boolean;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * DRY_RUN defaults to true: the workflow fetches, summarizes, and synthesizes a
 * report but prints it to the console instead of writing to Notion unless DRY_RUN
 * is explicitly "false" (and a NOTION_DATABASE_ID is set).
 */
export function loadConfig(
  input: ResearchInput = {},
  env: NodeJS.ProcessEnv = process.env,
): ResearchConfig {
  const topic = input.topic ?? env.RESEARCH_TOPIC;
  if (!topic) {
    throw new Error(
      "No topic configured. Set RESEARCH_TOPIC or pass { topic } to research.runResearch.",
    );
  }

  const urls = input.urls ?? parseList(env.RESEARCH_URLS);
  if (urls.length === 0) {
    throw new Error(
      "No sources configured. Set RESEARCH_URLS (comma/newline separated) or pass { urls }.",
    );
  }

  const maxSources = input.maxSources ?? numberFromEnv(env.RESEARCH_MAX_SOURCES, 8);

  return {
    topic,
    urls: urls.slice(0, maxSources),
    notionDatabaseId: input.notionDatabaseId ?? env.NOTION_DATABASE_ID,
    notionTitleProperty: input.notionTitleProperty ?? env.NOTION_TITLE_PROPERTY ?? "Name",
    maxSources,
    model: input.model ?? env.LLM_MODEL,
    dryRun: input.dryRun ?? env.DRY_RUN !== "false",
  };
}

/** Split a comma/newline-separated env value into trimmed, non-empty entries. */
export function parseList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}
