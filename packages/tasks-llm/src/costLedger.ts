import { Redis } from "ioredis";
import { estimateCostUsd } from "./pricing.js";
import type { LlmUsage } from "./types.js";

/**
 * The slice of a KV store the cost ledger needs. Structurally compatible with
 * @render-lab/tasks-render-kv's KvPort (which adds listPush/listRange in the
 * same change), but this package takes no dependency on it — mirroring
 * tasks-agent's agent.memory pattern.
 */
export interface CostLedgerPort {
  listPush(key: string, values: string[], ttlSeconds?: number): Promise<number>;
  listRange(key: string, start?: number, stop?: number): Promise<string[]>;
  del(keys: string[]): Promise<number>;
}

/** One ledger line: a single llm.* provider attempt. */
export interface CostRecord {
  task: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  /** ISO timestamp of the attempt (side effects are per-attempt; fine inside a task). */
  at: string;
}

export const ledgerKey = (ledgerId: string): string => `llm:cost:${ledgerId}`;

/** Ledger TTL backstop so crashed runs clean themselves up. */
export const DEFAULT_LEDGER_TTL_SECONDS = 172_800; // 48h

export function ledgerTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.LLM_COST_LEDGER_TTL_SECONDS;
  if (!raw) return DEFAULT_LEDGER_TTL_SECONDS;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(
      `LLM_COST_LEDGER_TTL_SECONDS must be a positive number of seconds, got "${raw}"`,
    );
  }
  return Math.floor(n);
}

let sharedPort: CostLedgerPort | undefined;

/** Test hook: drop the memoized default port. */
export function resetSharedLedgerPort(): void {
  sharedPort = undefined;
}

/**
 * Default ledger port: ioredis over REDIS_URL (the tasks-render-kv contract).
 * Deliberately self-wired — unlike agent.memory there IS a default, because the
 * ledger fails loudly instead of silently losing data (see ADR). The env var is
 * validated here (cheap, fail-close, pre-spend); the client itself is only
 * constructed on the first operation.
 */
export function defaultCostLedgerPort(
  env: NodeJS.ProcessEnv = process.env,
): CostLedgerPort {
  if (sharedPort) return sharedPort;
  const url = env.REDIS_URL;
  if (!url) {
    throw new Error(
      "llm cost ledger: REDIS_URL is required when a `ledger` is passed to an llm task. " +
        "Link a Render Key Value instance, or drop the ledger input to disable cost tracking.",
    );
  }
  let client: Redis | undefined;
  const getClient = (): Redis => (client ??= new Redis(url));
  sharedPort = {
    async listPush(key, values, ttlSeconds) {
      const c = getClient();
      const length = await c.rpush(key, ...values);
      if (ttlSeconds !== undefined) await c.expire(key, ttlSeconds);
      return length;
    },
    async listRange(key, start = 0, stop = -1) {
      return getClient().lrange(key, start, stop);
    },
    async del(keys) {
      if (keys.length === 0) return 0;
      return getClient().del(...keys);
    },
  };
  return sharedPort;
}

/**
 * Resolve the port an impl should use, BEFORE its provider call: misconfiguration
 * (ledger requested, no port, no REDIS_URL) must fail pre-spend, not after money
 * was spent. Returns undefined when no ledger was requested.
 */
export function resolveLedgerPort(
  ledger: string | undefined,
  port?: CostLedgerPort,
  env: NodeJS.ProcessEnv = process.env,
): CostLedgerPort | undefined {
  if (!ledger) return undefined;
  return port ?? defaultCostLedgerPort(env);
}

/**
 * Price a provider usage into LlmUsage and, when a ledger is active, append one
 * CostRecord — best-effort: a failed append warns and never throws, because
 * failing the task would trigger a durable retry that re-bills the provider call.
 */
export async function finishUsage(opts: {
  task: string;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  ledger?: string;
  port?: CostLedgerPort;
  env?: NodeJS.ProcessEnv;
}): Promise<LlmUsage | undefined> {
  const env = opts.env ?? process.env;
  const usage: LlmUsage | undefined = opts.usage
    ? {
        inputTokens: opts.usage.inputTokens,
        outputTokens: opts.usage.outputTokens,
        estimatedCostUsd: estimateCostUsd(opts.model, opts.usage, env),
      }
    : undefined;

  if (opts.ledger && opts.port) {
    const record: CostRecord = {
      task: opts.task,
      model: opts.model,
      inputTokens: opts.usage?.inputTokens,
      outputTokens: opts.usage?.outputTokens,
      estimatedCostUsd: usage?.estimatedCostUsd,
      at: new Date().toISOString(),
    };
    try {
      await opts.port.listPush(
        ledgerKey(opts.ledger),
        [JSON.stringify(record)],
        ledgerTtlSeconds(env),
      );
    } catch (err) {
      console.warn(
        `llm cost ledger: failed to append record for ${opts.task}: ` +
          `${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return usage;
}
