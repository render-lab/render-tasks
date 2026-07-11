/** One unit of work: a stable id (the upsert/lock key) and a URL to fetch. */
export interface BatchItem {
  id: string;
  url: string;
}

/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface BatchInput {
  items?: BatchItem[];
  /** Target table (trusted identifier — interpolated into SQL). */
  table?: string;
  /** Provider-prefixed model id, e.g. "anthropic/claude-opus-4-8". */
  model?: string;
  maxWords?: number;
  lockTtlSeconds?: number;
}

export interface BatchConfig {
  items: BatchItem[];
  table: string;
  model?: string;
  maxWords: number;
  lockTtlSeconds: number;
}

/** A small default work-list so the demo runs with zero configuration. */
const DEFAULT_ITEMS: BatchItem[] = [
  { id: "example-com", url: "https://example.com" },
  { id: "render-docs", url: "https://render.com/docs/workflows" },
];

/** Table/column names can't be parameterized, so guard against injection. */
function safeIdentifier(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`Unsafe SQL identifier: ${JSON.stringify(name)} (letters, digits, _ only).`);
  }
  return name;
}

function parseItems(raw: string | undefined): BatchItem[] | undefined {
  if (!raw) return undefined;
  const parsed = JSON.parse(raw) as BatchItem[];
  if (!Array.isArray(parsed) || parsed.some((i) => !i?.id || !i?.url)) {
    throw new Error("BATCH_ITEMS must be a JSON array of { id, url }.");
  }
  return parsed;
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 * Nothing is required — the pipeline runs against Render Postgres + Key Value
 * (via `DATABASE_URL` / `REDIS_URL`, read lazily by the task packages).
 */
export function loadConfig(
  input: BatchInput = {},
  env: NodeJS.ProcessEnv = process.env,
): BatchConfig {
  return {
    items: input.items ?? parseItems(env.BATCH_ITEMS) ?? DEFAULT_ITEMS,
    table: safeIdentifier(input.table ?? env.BATCH_TABLE ?? "documents"),
    model: input.model ?? env.LLM_MODEL,
    maxWords: input.maxWords ?? numberFromEnv(env.BATCH_MAX_WORDS, 80),
    lockTtlSeconds: input.lockTtlSeconds ?? numberFromEnv(env.BATCH_LOCK_TTL, 300),
  };
}
