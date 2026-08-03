import { Redis } from "ioredis";
import { estimateCostUsd, getPricing } from "./pricing.js";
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

/**
 * Validate cost-tracking config — the pricing table shape and the ledger TTL — so
 * malformed `LLM_PRICING` or `LLM_COST_LEDGER_TTL_SECONDS` throws HERE, pre-spend,
 * rather than after the provider call has already been made. `resolveLedgerPort`
 * calls this whenever a ledger is requested (see below).
 *
 * Note: `LLM_PRICING` also affects usage pricing when NO ledger is used at all
 * (`finishUsage` still calls `estimateCostUsd`), and that path never reaches this
 * function — an impl only calls `resolveLedgerPort`, which returns early when
 * `ledger` is unset. For that no-ledger case, `finishUsage` degrades instead of
 * throwing (warns once, reports `estimatedCostUsd: undefined`) so a config problem
 * never surfaces as a post-spend throw. See `finishUsage`.
 */
export function validateCostConfig(env: NodeJS.ProcessEnv = process.env): void {
  getPricing(env);
  ledgerTtlSeconds(env);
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
 * (ledger requested, no port, no REDIS_URL, malformed `LLM_PRICING`, bad
 * `LLM_COST_LEDGER_TTL_SECONDS`) must fail pre-spend, not after money was spent.
 * Returns undefined when no ledger was requested — and in that case no config is
 * validated here at all (see `validateCostConfig` for why that's still safe).
 */
export function resolveLedgerPort(
  ledger: string | undefined,
  port?: CostLedgerPort,
  env: NodeJS.ProcessEnv = process.env,
): CostLedgerPort | undefined {
  if (!ledger) return undefined;
  validateCostConfig(env);
  return port ?? defaultCostLedgerPort(env);
}

/**
 * Price a provider usage into LlmUsage and, when a ledger is active, append one
 * CostRecord. Called AFTER the provider call, so nothing here may throw:
 *
 * - Pricing (`estimateCostUsd` → `getPricing`) is called after the provider spend
 *   already happened, so an unexpected pricing error is caught and degrades to
 *   `estimatedCostUsd: undefined` (one `console.warn`) instead of throwing. For
 *   ledger-carrying calls this is defense in depth — malformed `LLM_PRICING`
 *   should already have thrown pre-spend via `resolveLedgerPort` /
 *   `validateCostConfig`. For calls with **no ledger at all**, this is the ONLY
 *   place `LLM_PRICING` is ever validated, since impls skip `resolveLedgerPort`'s
 *   validation entirely when no ledger is requested — so a bad `LLM_PRICING` here
 *   degrades rather than failing an already-spent call.
 * - The ledger append itself is best-effort: a failed `listPush` warns and never
 *   throws, because failing the task would trigger a durable retry that re-bills
 *   the provider call to fix an observability write. This is the ONLY
 *   warn-and-continue path for ledger writes — the TTL is evaluated once, outside
 *   this try/catch, because by the time a ledger is present here
 *   `resolveLedgerPort` has already validated it pre-spend and it cannot throw for
 *   real ledger-carrying calls.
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

  let estimatedCostUsd: number | undefined;
  if (opts.usage) {
    try {
      estimatedCostUsd = estimateCostUsd(opts.model, opts.usage, env);
    } catch (err) {
      console.warn(
        `llm cost ledger: pricing lookup failed for ${opts.task} (${opts.model}), ` +
          `continuing without a cost estimate: ${err instanceof Error ? err.message : String(err)}`,
      );
      estimatedCostUsd = undefined;
    }
  }

  const usage: LlmUsage | undefined = opts.usage
    ? {
        inputTokens: opts.usage.inputTokens,
        outputTokens: opts.usage.outputTokens,
        estimatedCostUsd,
      }
    : undefined;

  if (opts.ledger && opts.port) {
    const record: CostRecord = {
      task: opts.task,
      model: opts.model,
      inputTokens: opts.usage?.inputTokens,
      outputTokens: opts.usage?.outputTokens,
      estimatedCostUsd,
      at: new Date().toISOString(),
    };
    const ttlSeconds = ledgerTtlSeconds(env);
    try {
      await opts.port.listPush(ledgerKey(opts.ledger), [JSON.stringify(record)], ttlSeconds);
    } catch (err) {
      console.warn(
        `llm cost ledger: failed to append record for ${opts.task}: ` +
          `${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return usage;
}
