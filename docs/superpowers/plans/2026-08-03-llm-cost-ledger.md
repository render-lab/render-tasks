# Run-Scoped LLM Cost Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-run LLM cost breakdown + totals: every `llm.*` task can append a usage record to a KV-backed, TTL-bounded ledger keyed by a caller-passed `ledger` id; `llm.costReport` reads it back aggregated.

**Architecture:** Leaf-append design (spec: `docs/superpowers/specs/2026-08-03-llm-usage-cost-design.md`). Correlation travels in task inputs (`ledger?: string`) because the SDK exposes no run identity to tasks. `tasks-render-kv` gains general list ops; `tasks-llm` gains a pricing table, a minimal structural `CostLedgerPort` (KV-pack-compatible, lazily self-wired from `REDIS_URL`, injectable), per-result `usage`, and `openCostLedger`/`costReport`/`withLedger`; `tasks-agent` forwards the ledger id through its reasoning tasks.

**Tech Stack:** TypeScript ESM, pnpm workspaces, vitest (Tier 1 hermetic, fakes at the port boundary), `@renderinc/sdk` task wrapper, ioredis.

## Global Constraints

- `@renderinc/sdk` stays a **peer dependency pinned to 0.6.0** in every package; never a regular dep (ADR-0001).
- Only JSON-serializable DTOs cross task boundaries (ADR-0003); every new input/result field is plain JSON.
- Every new task file exports both the wrapped task and the raw `*Impl` (ADR-0004), uses the package's retry constant, one task per file, re-exported from `index.ts` (otherwise it never registers).
- Credentials/config read **lazily at first use, never at import** (ADR-0007). No Redis client construction at import time.
- Tier 1 tests are hermetic: no network, no secrets, fakes injected via deps (ADR-0010). Run with `pnpm -C packages/<pkg> test`.
- Ledger appends are **best-effort**: a KV write failure must never fail an llm task (a durable retry would re-bill the provider call). Misconfiguration (`ledger` set, no `REDIS_URL`) must throw **before** the provider call.
- Existing behavior unchanged when no `ledger` is passed: no KV code runs, no client constructed.
- Commit messages: conventional style matching repo history (`feat(tasks-llm): ...`); **no Co-Authored-By trailer**.

---

### Task 0: Branch

- [ ] **Step 1: Create the feature branch**

```bash
git checkout -b feat/llm-cost-ledger
```

---

### Task 1: `tasks-render-kv` list operations

**Files:**
- Modify: `packages/tasks-render-kv/src/client.ts` (KvPort + redisPort)
- Modify: `packages/tasks-render-kv/src/types.ts`
- Create: `packages/tasks-render-kv/src/listPush.ts`
- Create: `packages/tasks-render-kv/src/listRange.ts`
- Modify: `packages/tasks-render-kv/src/index.ts`
- Modify: `packages/tasks-render-kv/test/tasks.test.ts`
- Modify: `packages/tasks-render-kv/README.md` (task table + one-line docs)

**Interfaces:**
- Produces (later tasks structurally depend on these port methods):
  - `KvPort.listPush(key: string, values: string[], ttlSeconds?: number): Promise<number>` — RPUSH; refreshes TTL when `ttlSeconds` given; throws on empty `values`.
  - `KvPort.listRange(key: string, start?: number, stop?: number): Promise<string[]>` — LRANGE; defaults `start=0`, `stop=-1` (whole list).
  - Tasks `kv.listPush` (`{key, values, ttlSeconds?} → {length}`) and `kv.listRange` (`{key, start?, stop?} → {values}`).

- [ ] **Step 1: Write the failing tests** — append to `packages/tasks-render-kv/test/tasks.test.ts`. First extend `fakeDeps` with the two new methods (same thrower-default pattern):

```ts
// inside fakeDeps(...) returned kv object, add:
      listPush: port.listPush ?? (notCalled("listPush") as any),
      listRange: port.listRange ?? (notCalled("listRange") as any),
```

```ts
import { listPushImpl } from "../src/listPush.js";
import { listRangeImpl } from "../src/listRange.js";

describe("listPushImpl", () => {
  it("forwards key/values/ttl and returns the new length", async () => {
    const listPush = vi.fn(async () => 3);
    const res = await listPushImpl(
      { key: "k", values: ["a", "b"], ttlSeconds: 60 },
      fakeDeps({ listPush }),
    );
    expect(listPush).toHaveBeenCalledWith("k", ["a", "b"], 60);
    expect(res).toEqual({ length: 3 });
  });
  it("omits ttl when not given", async () => {
    const listPush = vi.fn(async () => 1);
    await listPushImpl({ key: "k", values: ["a"] }, fakeDeps({ listPush }));
    expect(listPush).toHaveBeenCalledWith("k", ["a"], undefined);
  });
});

describe("listRangeImpl", () => {
  it("defaults to the whole list", async () => {
    const listRange = vi.fn(async () => ["a", "b"]);
    const res = await listRangeImpl({ key: "k" }, fakeDeps({ listRange }));
    expect(listRange).toHaveBeenCalledWith("k", undefined, undefined);
    expect(res).toEqual({ values: ["a", "b"] });
  });
  it("passes explicit bounds", async () => {
    const listRange = vi.fn(async () => ["b"]);
    await listRangeImpl({ key: "k", start: 1, stop: 1 }, fakeDeps({ listRange }));
    expect(listRange).toHaveBeenCalledWith("k", 1, 1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-render-kv test`
Expected: FAIL — cannot resolve `../src/listPush.js`.

- [ ] **Step 3: Implement.** In `src/client.ts`, add to the `KvPort` interface:

```ts
  /** RPUSH values (≥1) onto a list; refresh TTL when given. Resolves the new length. */
  listPush(key: string, values: string[], ttlSeconds?: number): Promise<number>;
  /** LRANGE — whole list by default (start 0, stop -1). */
  listRange(key: string, start?: number, stop?: number): Promise<string[]>;
```

and to the object returned by `redisPort(...)`:

```ts
    async listPush(key, values, ttlSeconds) {
      if (values.length === 0) {
        throw new Error("kv.listPush requires at least one value");
      }
      const client = getClient();
      const length = await client.rpush(key, ...values);
      if (ttlSeconds !== undefined) await client.expire(key, ttlSeconds);
      return length;
    },
    async listRange(key, start = 0, stop = -1) {
      return getClient().lrange(key, start, stop);
    },
```

In `src/types.ts`, add:

```ts
export interface ListPushInput {
  key: string;
  /** Values to append (RPUSH); must be non-empty. */
  values: string[];
  /** Refresh the key's TTL after the push. */
  ttlSeconds?: number;
}

export interface ListPushResult {
  /** List length after the push. */
  length: number;
}

export interface ListRangeInput {
  key: string;
  /** Zero-based start index. Default 0. */
  start?: number;
  /** Inclusive stop index; -1 = end of list. Default -1. */
  stop?: number;
}

export interface ListRangeResult {
  values: string[];
}
```

Create `src/listPush.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { ListPushInput, ListPushResult } from "./types.js";

/** Raw implementation of kv.listPush — append values to a list, optionally refreshing its TTL. */
export async function listPushImpl(
  input: ListPushInput,
  deps: KvDeps = defaultDeps,
): Promise<ListPushResult> {
  const length = await deps.kv.listPush(input.key, input.values, input.ttlSeconds);
  return { length };
}

/** Append values to a list (RPUSH), optionally refreshing its TTL. */
export const listPush = task({ name: "kv.listPush", retry: KV_RETRY }, listPushImpl);
```

Create `src/listRange.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type KvDeps } from "./client.js";
import { KV_RETRY } from "./retry.js";
import type { ListRangeInput, ListRangeResult } from "./types.js";

/** Raw implementation of kv.listRange — read a slice of a list (whole list by default). */
export async function listRangeImpl(
  input: ListRangeInput,
  deps: KvDeps = defaultDeps,
): Promise<ListRangeResult> {
  const values = await deps.kv.listRange(input.key, input.start, input.stop);
  return { values };
}

/** Read a list slice (LRANGE; whole list by default). */
export const listRange = task({ name: "kv.listRange", retry: KV_RETRY }, listRangeImpl);
```

In `src/index.ts`, add (and extend the header comment's task list to mention `kv.listPush`/`kv.listRange`):

```ts
export { listPush, listPushImpl } from "./listPush.js";
export { listRange, listRangeImpl } from "./listRange.js";
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-render-kv test && pnpm -C packages/tasks-render-kv typecheck`
Expected: PASS.

- [ ] **Step 5: Update README** — add `kv.listPush` and `kv.listRange` rows to the task table in `packages/tasks-render-kv/README.md`, matching the existing rows' format (input/output columns from the Interfaces block above).

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-render-kv
git commit -m "feat(tasks-render-kv): list ops — kv.listPush / kv.listRange + KvPort listPush/listRange"
```

---

### Task 2: `tasks-llm` pricing table

**Files:**
- Create: `packages/tasks-llm/src/pricing.ts`
- Create: `packages/tasks-llm/test/pricing.test.ts`

**Interfaces:**
- Produces:
  - `interface ModelPricing { inputUsdPerMTok: number; outputUsdPerMTok?: number }`
  - `DEFAULT_PRICING: Record<string, ModelPricing>` — keyed by provider-prefixed model id.
  - `getPricing(env?: NodeJS.ProcessEnv): Record<string, ModelPricing>` — defaults merged with `LLM_PRICING` JSON; throws on malformed JSON.
  - `estimateCostUsd(model: string, usage: {inputTokens?: number; outputTokens?: number}, env?: NodeJS.ProcessEnv): number | undefined` — `undefined` for unknown model or when both token counts are absent.

- [ ] **Step 1: Write the failing tests** — create `packages/tasks-llm/test/pricing.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { DEFAULT_PRICING, estimateCostUsd, getPricing } from "../src/pricing.js";

describe("estimateCostUsd", () => {
  it("prices a known model from tokens", () => {
    // anthropic/claude-opus-4-8: $5/MTok in, $25/MTok out
    const cost = estimateCostUsd(
      "anthropic/claude-opus-4-8",
      { inputTokens: 1_000_000, outputTokens: 1_000_000 },
      {},
    );
    expect(cost).toBeCloseTo(30, 10);
  });
  it("returns undefined for an unknown model — never guesses", () => {
    expect(
      estimateCostUsd("someprovider/mystery", { inputTokens: 10 }, {}),
    ).toBeUndefined();
  });
  it("returns undefined when no token counts are present", () => {
    expect(estimateCostUsd("anthropic/claude-opus-4-8", {}, {})).toBeUndefined();
  });
  it("prices input-only usage (embeddings)", () => {
    const cost = estimateCostUsd(
      "openai/text-embedding-3-small",
      { inputTokens: 1_000_000 },
      {},
    );
    expect(cost).toBeCloseTo(DEFAULT_PRICING["openai/text-embedding-3-small"]!.inputUsdPerMTok, 10);
  });
});

describe("getPricing / LLM_PRICING override", () => {
  it("merges the env override over the defaults", () => {
    const env = {
      LLM_PRICING: JSON.stringify({
        "anthropic/claude-opus-4-8": { inputUsdPerMTok: 1, outputUsdPerMTok: 2 },
        "my/gateway-model": { inputUsdPerMTok: 7 },
      }),
    };
    const pricing = getPricing(env);
    expect(pricing["anthropic/claude-opus-4-8"]).toEqual({ inputUsdPerMTok: 1, outputUsdPerMTok: 2 });
    expect(pricing["my/gateway-model"]).toEqual({ inputUsdPerMTok: 7 });
    expect(pricing["anthropic/claude-haiku-4-5"]).toEqual(DEFAULT_PRICING["anthropic/claude-haiku-4-5"]);
  });
  it("throws on malformed LLM_PRICING JSON", () => {
    expect(() => getPricing({ LLM_PRICING: "{nope" })).toThrow(/LLM_PRICING/);
  });
  it("throws when LLM_PRICING is not an object", () => {
    expect(() => getPricing({ LLM_PRICING: "[1,2]" })).toThrow(/LLM_PRICING/);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-llm test pricing`
Expected: FAIL — cannot resolve `../src/pricing.js`.

- [ ] **Step 3: Implement** — create `packages/tasks-llm/src/pricing.ts`. **Implementer note:** the Anthropic prices below come from docs cached 2026-06-24; verify all rows (especially OpenAI) against the providers' current pricing pages while implementing, and update the cached-as-of comment to what you verified.

```ts
// Estimated list prices per million tokens, keyed by the provider-prefixed model
// string callers pass to the llm.* tasks (kept whole through gateways, so gateway
// calls to known models still price). These are ESTIMATES for observability —
// never invoices. Cached as of 2026-08-03; override or extend via LLM_PRICING.

export interface ModelPricing {
  inputUsdPerMTok: number;
  /** Absent for embeddings models (no output tokens). */
  outputUsdPerMTok?: number;
}

export const DEFAULT_PRICING: Record<string, ModelPricing> = {
  "anthropic/claude-fable-5": { inputUsdPerMTok: 10, outputUsdPerMTok: 50 },
  "anthropic/claude-opus-4-8": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "anthropic/claude-opus-4-7": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "anthropic/claude-opus-4-6": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "anthropic/claude-sonnet-5": { inputUsdPerMTok: 3, outputUsdPerMTok: 15 },
  "anthropic/claude-sonnet-4-6": { inputUsdPerMTok: 3, outputUsdPerMTok: 15 },
  "anthropic/claude-haiku-4-5": { inputUsdPerMTok: 1, outputUsdPerMTok: 5 },
  "openai/gpt-4o": { inputUsdPerMTok: 2.5, outputUsdPerMTok: 10 },
  "openai/gpt-4o-mini": { inputUsdPerMTok: 0.15, outputUsdPerMTok: 0.6 },
  "openai/text-embedding-3-small": { inputUsdPerMTok: 0.02 },
  "openai/text-embedding-3-large": { inputUsdPerMTok: 0.13 },
};

/**
 * The effective pricing table: DEFAULT_PRICING with the LLM_PRICING env JSON
 * merged over it (add or override models). Malformed JSON throws — silently
 * ignoring a user's pricing config is worse than failing loud.
 */
export function getPricing(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, ModelPricing> {
  const raw = env.LLM_PRICING;
  if (!raw) return DEFAULT_PRICING;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `LLM_PRICING is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(
      'LLM_PRICING must be a JSON object keyed by provider-prefixed model id, e.g. {"anthropic/claude-opus-4-8":{"inputUsdPerMTok":5,"outputUsdPerMTok":25}}',
    );
  }
  return { ...DEFAULT_PRICING, ...(parsed as Record<string, ModelPricing>) };
}

/**
 * Estimated USD for a call. Undefined when the model isn't in the table (never
 * guessed) or when no token counts are available.
 */
export function estimateCostUsd(
  model: string,
  usage: { inputTokens?: number; outputTokens?: number },
  env: NodeJS.ProcessEnv = process.env,
): number | undefined {
  const pricing = getPricing(env)[model];
  if (!pricing) return undefined;
  if (usage.inputTokens === undefined && usage.outputTokens === undefined) return undefined;
  const input = (usage.inputTokens ?? 0) * pricing.inputUsdPerMTok;
  const output = (usage.outputTokens ?? 0) * (pricing.outputUsdPerMTok ?? 0);
  return (input + output) / 1_000_000;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-llm test pricing`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-llm/src/pricing.ts packages/tasks-llm/test/pricing.test.ts
git commit -m "feat(tasks-llm): pricing table — bundled per-model estimates with LLM_PRICING override"
```

---

### Task 3: `tasks-llm` cost-ledger core (`LlmUsage`, port, `finishUsage`)

**Files:**
- Modify: `packages/tasks-llm/src/types.ts` (add `LlmUsage`; do **not** touch input/result interfaces yet — Tasks 4–6 do that per task)
- Create: `packages/tasks-llm/src/costLedger.ts`
- Create: `packages/tasks-llm/test/costLedger.test.ts`
- Modify: `packages/tasks-llm/package.json` (add `ioredis` dependency)

**Interfaces:**
- Consumes: `estimateCostUsd` from Task 2.
- Produces (Tasks 4–8 depend on these exact names):
  - `interface LlmUsage { inputTokens?: number; outputTokens?: number; estimatedCostUsd?: number }` (in `types.ts`)
  - `interface CostLedgerPort { listPush(key, values, ttlSeconds?): Promise<number>; listRange(key, start?, stop?): Promise<string[]>; del(keys: string[]): Promise<number> }`
  - `interface CostRecord { task: string; model: string; inputTokens?: number; outputTokens?: number; estimatedCostUsd?: number; at: string }`
  - `ledgerKey(ledgerId: string): string` → `` `llm:cost:${ledgerId}` ``
  - `DEFAULT_LEDGER_TTL_SECONDS = 172_800`; `ledgerTtlSeconds(env?): number` (env `LLM_COST_LEDGER_TTL_SECONDS`, throws on non-positive/NaN)
  - `defaultCostLedgerPort(env?): CostLedgerPort` — throws without `REDIS_URL`; module-singleton ioredis port, client constructed lazily on first op
  - `resetSharedLedgerPort(): void` — test hook
  - `resolveLedgerPort(ledger: string | undefined, port?: CostLedgerPort, env?): CostLedgerPort | undefined` — `undefined` when no ledger; throws (via default) when ledger set, no port injected, and no `REDIS_URL`
  - `finishUsage(opts: { task: string; model: string; usage?: {inputTokens?: number; outputTokens?: number}; ledger?: string; port?: CostLedgerPort; env?: NodeJS.ProcessEnv }): Promise<LlmUsage | undefined>` — best-effort append when `ledger` && `port`, returns the priced `LlmUsage`

- [ ] **Step 1: Write the failing tests** — create `packages/tasks-llm/test/costLedger.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import {
  defaultCostLedgerPort,
  finishUsage,
  ledgerKey,
  ledgerTtlSeconds,
  resetSharedLedgerPort,
  resolveLedgerPort,
  type CostLedgerPort,
} from "../src/costLedger.js";

function memPort(): CostLedgerPort & { pushed: Array<[string, string[], number | undefined]> } {
  const pushed: Array<[string, string[], number | undefined]> = [];
  return {
    pushed,
    async listPush(key, values, ttlSeconds) {
      pushed.push([key, values, ttlSeconds]);
      return pushed.length;
    },
    async listRange() {
      return [];
    },
    async del() {
      return 0;
    },
  };
}

describe("ledgerTtlSeconds", () => {
  it("defaults to 48h", () => {
    expect(ledgerTtlSeconds({})).toBe(172_800);
  });
  it("honors the env override", () => {
    expect(ledgerTtlSeconds({ LLM_COST_LEDGER_TTL_SECONDS: "60" })).toBe(60);
  });
  it("throws on a non-positive or non-numeric override", () => {
    expect(() => ledgerTtlSeconds({ LLM_COST_LEDGER_TTL_SECONDS: "0" })).toThrow();
    expect(() => ledgerTtlSeconds({ LLM_COST_LEDGER_TTL_SECONDS: "soon" })).toThrow();
  });
});

describe("resolveLedgerPort", () => {
  it("returns undefined when no ledger is requested — no config needed", () => {
    expect(resolveLedgerPort(undefined, undefined, {})).toBeUndefined();
  });
  it("prefers an injected port", () => {
    const port = memPort();
    expect(resolveLedgerPort("L1", port, {})).toBe(port);
  });
  it("fails loudly when a ledger is requested but REDIS_URL is unset", () => {
    resetSharedLedgerPort();
    expect(() => resolveLedgerPort("L1", undefined, {})).toThrow(/REDIS_URL/);
  });
});

describe("defaultCostLedgerPort", () => {
  it("does not connect at construction (lazy client)", () => {
    resetSharedLedgerPort();
    // Construction with a URL present must not throw or connect.
    const port = defaultCostLedgerPort({ REDIS_URL: "redis://localhost:1" });
    expect(typeof port.listPush).toBe("function");
    resetSharedLedgerPort();
  });
});

describe("finishUsage", () => {
  it("prices usage and appends a record with the TTL", async () => {
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      usage: { inputTokens: 1000, outputTokens: 200 },
      ledger: "L1",
      port,
      env: {},
    });
    expect(usage).toEqual({
      inputTokens: 1000,
      outputTokens: 200,
      estimatedCostUsd: (1000 * 5 + 200 * 25) / 1_000_000,
    });
    expect(port.pushed).toHaveLength(1);
    const [key, values, ttl] = port.pushed[0]!;
    expect(key).toBe(ledgerKey("L1"));
    expect(ttl).toBe(172_800);
    const rec = JSON.parse(values[0]!);
    expect(rec).toMatchObject({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      inputTokens: 1000,
      outputTokens: 200,
    });
    expect(typeof rec.at).toBe("string");
  });

  it("returns usage without appending when no ledger is set", async () => {
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      usage: { inputTokens: 10 },
      port,
      env: {},
    });
    expect(usage?.inputTokens).toBe(10);
    expect(port.pushed).toHaveLength(0);
  });

  it("appends a token-less record when the provider returned no usage", async () => {
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.complete",
      model: "my/gateway-model",
      ledger: "L1",
      port,
      env: {},
    });
    expect(usage).toBeUndefined();
    expect(port.pushed).toHaveLength(1);
    const rec = JSON.parse(port.pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.complete");
    expect(rec.inputTokens).toBeUndefined();
  });

  it("is best-effort: a failing port warns but does not throw", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const port: CostLedgerPort = {
      listPush: async () => {
        throw new Error("kv down");
      },
      listRange: async () => [],
      del: async () => 0,
    };
    const usage = await finishUsage({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      usage: { inputTokens: 5 },
      ledger: "L1",
      port,
      env: {},
    });
    expect(usage?.inputTokens).toBe(5);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("leaves estimatedCostUsd undefined for unknown models", async () => {
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.classify",
      model: "someprovider/mystery",
      usage: { inputTokens: 5 },
      ledger: "L1",
      port,
      env: {},
    });
    expect(usage).toEqual({ inputTokens: 5, outputTokens: undefined, estimatedCostUsd: undefined });
    const rec = JSON.parse(port.pushed[0]![1][0]!);
    expect(rec.estimatedCostUsd).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-llm test costLedger`
Expected: FAIL — cannot resolve `../src/costLedger.js`.

- [ ] **Step 3: Implement.** In `packages/tasks-llm/src/types.ts`, add near the top:

```ts
/**
 * Token usage and estimated cost for one llm.* call. Optional everywhere:
 * gateways may not return usage, and cost is undefined for models missing
 * from the pricing table (see pricing.ts) — never guessed.
 */
export interface LlmUsage {
  /** Prompt tokens billed by the provider. */
  inputTokens?: number;
  /** Completion tokens billed by the provider (absent for embeddings). */
  outputTokens?: number;
  /** Estimated USD from the pricing table (LLM_PRICING overridable). Estimates, not invoices. */
  estimatedCostUsd?: number;
}
```

In `packages/tasks-llm/package.json`, add to `dependencies`:

```json
    "ioredis": "^5.4.0",
```

then run `pnpm install`.

Create `packages/tasks-llm/src/costLedger.ts`:

```ts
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
```

**Note:** `finishUsage` appends only when both `ledger` and `port` are set; impls always obtain `port` via `resolveLedgerPort(input.ledger, deps.costLedger)` first (Task 4), so a requested ledger always has a port — but adjust the token-less test above to pass `port` (it does). Also update the test's "appends a token-less record" call to include `port` — it already does.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-llm test && pnpm -C packages/tasks-llm typecheck`
Expected: PASS (existing tests untouched).

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-llm/src/costLedger.ts packages/tasks-llm/test/costLedger.test.ts packages/tasks-llm/src/types.ts packages/tasks-llm/package.json pnpm-lock.yaml
git commit -m "feat(tasks-llm): cost-ledger core — CostLedgerPort, finishUsage, lazy REDIS_URL default"
```

---

### Task 4: Wire ledger + usage into chat impls, group A (classify, summarize, translate, moderate)

**Files:**
- Modify: `packages/tasks-llm/src/chat.ts` (LlmDeps)
- Modify: `packages/tasks-llm/src/classify.ts`, `src/summarize.ts`, `src/translate.ts`, `src/moderate.ts`
- Modify: `packages/tasks-llm/src/types.ts` (ledger/usage fields for these four)
- Modify: `packages/tasks-llm/test/classify.test.ts`, `test/summarize.test.ts`, `test/translate.test.ts`, `test/moderate.test.ts`

**Interfaces:**
- Consumes: `resolveLedgerPort`, `finishUsage`, `CostLedgerPort` (Task 3).
- Produces: `LlmDeps.costLedger?: CostLedgerPort`; each of `ClassifyInput`/`SummarizeInput`/`TranslateInput`/`ModerateInput` gains `ledger?: string`; each corresponding result gains `usage?: LlmUsage`.

- [ ] **Step 1: Write the failing tests.** In each of the four test files, extend the fake chat to return usage and add two tests (shown for classify; repeat with the task's own impl, input shape, and task name — `llm.summarize`, `llm.translate`, `llm.moderate`):

```ts
// classify.test.ts — add imports:
import type { CostLedgerPort } from "../src/costLedger.js";

// add a usage-carrying reply helper next to the existing `reply`:
const replyWithUsage =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
    usage: { inputTokens: 100, outputTokens: 20 },
  });

function memLedger() {
  const pushed: Array<[string, string[]]> = [];
  const port: CostLedgerPort = {
    listPush: async (key, values) => {
      pushed.push([key, values]);
      return pushed.length;
    },
    listRange: async () => [],
    del: async () => 0,
  };
  return { port, pushed };
}

// add tests:
it("returns usage from the provider", async () => {
  const res = await classifyImpl(
    { text: "t", labels, model: "anthropic/claude-opus-4-8" },
    { chat: replyWithUsage('{"labels":["bug"]}') },
  );
  expect(res.usage).toEqual({
    inputTokens: 100,
    outputTokens: 20,
    estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
  });
});

it("appends a ledger record when input.ledger is set", async () => {
  const { port, pushed } = memLedger();
  await classifyImpl(
    { text: "t", labels, model: "anthropic/claude-opus-4-8", ledger: "L1" },
    { chat: replyWithUsage('{"labels":["bug"]}'), costLedger: port },
  );
  expect(pushed).toHaveLength(1);
  expect(pushed[0]![0]).toBe("llm:cost:L1");
  const rec = JSON.parse(pushed[0]![1][0]!);
  expect(rec.task).toBe("llm.classify");
  expect(rec.model).toBe("anthropic/claude-opus-4-8");
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-llm test`
Expected: FAIL — `usage` undefined / `costLedger` not a known dep / `ledger` not a known input.

- [ ] **Step 3: Implement.** In `src/chat.ts`, extend `LlmDeps` (type-only import; no cycle — costLedger.ts does not import chat.ts):

```ts
import type { CostLedgerPort } from "./costLedger.js";

export interface LlmDeps {
  chat: ChatFn;
  /** IO for resolving `skills` sources (complete/chatTurn); defaults to real fetch/fs. */
  skills?: SkillDeps;
  /** Cost-ledger port; when an input carries `ledger` and this is unset, a default is wired lazily from REDIS_URL. */
  costLedger?: CostLedgerPort;
}
```

In `src/types.ts`, add to `ClassifyInput`, `SummarizeInput`, `TranslateInput`, `ModerateInput`:

```ts
  /** Cost-ledger id: when set, this call appends a usage record (see costReport). */
  ledger?: string;
```

and to `ClassifyResult`, `SummarizeResult`, `TranslateResult`, `ModerateResult`:

```ts
  /** Token usage and estimated cost for this call, when the provider reported it. */
  usage?: LlmUsage;
```

In each of the four impls, apply this exact pattern (shown for classify — the other three are identical except for the task name string and result fields). Resolve the port **before** `deps.chat` (fail-close pre-spend), finish after:

```ts
// add import:
import { finishUsage, resolveLedgerPort } from "./costLedger.js";

// first line after `const model = ...` resolution:
const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);

// after the deps.chat call and parsing, replace the return with:
const usage = await finishUsage({
  task: "llm.classify",
  model,
  usage: res.usage,
  ledger: input.ledger,
  port: ledgerPort,
});
return { labels, reasoning, model: res.model, usage };
```

(For summarize: `task: "llm.summarize"`, return `{ summary, model: res.model, usage }`. For translate: `task: "llm.translate"`, return `{ text, targetLang: input.targetLang, model: res.model, usage }` — match each file's existing return shape and just add `usage`.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-llm test && pnpm -C packages/tasks-llm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-llm
git commit -m "feat(tasks-llm): usage + cost-ledger wiring for classify/summarize/translate/moderate"
```

---

### Task 5: Wire ledger + usage into chat impls, group B (complete, chatTurn, extract, rerank)

**Files:**
- Modify: `packages/tasks-llm/src/complete.ts`, `src/chatTurn.ts`, `src/extract.ts`, `src/rerank.ts`
- Modify: `packages/tasks-llm/src/types.ts` (ledger/usage for these four)
- Modify: `packages/tasks-llm/test/complete.test.ts`, `test/chatTurn.test.ts`, `test/extract.test.ts`, `test/rerank.test.ts`

**Interfaces:**
- Consumes: `resolveLedgerPort`, `finishUsage` (Task 3); `LlmDeps.costLedger` (Task 4).
- Produces: `CompleteInput`/`ChatTurnInput`/`ExtractInput`/`RerankInput` gain `ledger?: string`; `CompleteResult`/`ChatTurnResult`/`ExtractResult`/`RerankResult` gain `usage?: LlmUsage`.

- [ ] **Step 1: Write the failing tests** — same two tests as Task 4 Step 1 (usage returned; ledger record appended with the right `task` name: `llm.complete`, `llm.chatTurn`, `llm.extract`, `llm.rerank`), adapted to each test file's existing fake-chat helper and input shape. Copy the `memLedger`/`replyWithUsage` helpers into each file (matching Task 4's code verbatim, with the reply text each impl expects — e.g. valid JSON for extract/rerank).

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-llm test`
Expected: FAIL for the four new test pairs.

- [ ] **Step 3: Implement** — same exact pattern as Task 4 Step 3 in each impl: `resolveLedgerPort` right after model resolution (before any `deps.chat` call), `finishUsage` before the return, `usage` added to the returned object with each file's existing fields otherwise unchanged. Task names: `"llm.complete"`, `"llm.chatTurn"`, `"llm.extract"`, `"llm.rerank"`. Note for complete/chatTurn: skills loading happens before the chat call — keep `resolveLedgerPort` before the chat call; before or after skills loading is fine.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-llm test && pnpm -C packages/tasks-llm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-llm
git commit -m "feat(tasks-llm): usage + cost-ledger wiring for complete/chatTurn/extract/rerank"
```

---

### Task 6: Wire ledger + usage into `llm.embed`

**Files:**
- Modify: `packages/tasks-llm/src/embedding.ts` (EmbedDeps)
- Modify: `packages/tasks-llm/src/embed.ts`
- Modify: `packages/tasks-llm/src/types.ts` (`EmbedInput.ledger`, `EmbedResult.usage`)
- Modify: `packages/tasks-llm/test/embed.test.ts`

**Interfaces:**
- Consumes: `resolveLedgerPort`, `finishUsage`, `CostLedgerPort` (Task 3).
- Produces: `EmbedDeps.costLedger?: CostLedgerPort`; `EmbedInput.ledger?: string`; `EmbedResult.usage?: LlmUsage`.

- [ ] **Step 1: Write the failing tests** — in `test/embed.test.ts`, extend the fake embed fn to return `usage: { inputTokens: 7 }` and add (mirroring Task 4's helpers):

```ts
it("returns usage and appends a ledger record when input.ledger is set", async () => {
  const { port, pushed } = memLedger();
  const res = await embedImpl(
    { texts: ["a"], model: "openai/text-embedding-3-small", ledger: "L1" },
    { embed: fakeEmbedWithUsage, costLedger: port },
  );
  expect(res.usage).toEqual({
    inputTokens: 7,
    outputTokens: undefined,
    estimatedCostUsd: (7 * 0.02) / 1_000_000,
  });
  const rec = JSON.parse(pushed[0]![1][0]!);
  expect(rec.task).toBe("llm.embed");
});
```

(`fakeEmbedWithUsage` = the file's existing fake embed fn with `usage: { inputTokens: 7 }` added to its return; `memLedger` copied verbatim from Task 4.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-llm test embed`
Expected: FAIL.

- [ ] **Step 3: Implement.** In `src/embedding.ts`, extend `EmbedDeps`:

```ts
import type { CostLedgerPort } from "./costLedger.js";

export interface EmbedDeps {
  embed: EmbedFn;
  /** Cost-ledger port; when an input carries `ledger` and this is unset, a default is wired lazily from REDIS_URL. */
  costLedger?: CostLedgerPort;
}
```

In `src/types.ts`, add `ledger?: string` to `EmbedInput` and `usage?: LlmUsage` to `EmbedResult` (same doc comments as Task 4). In `src/embed.ts` apply the standard pattern with `task: "llm.embed"` and the resolved provider-prefixed model string, passing `usage: res.usage` from the embed port result.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-llm test && pnpm -C packages/tasks-llm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-llm
git commit -m "feat(tasks-llm): usage + cost-ledger wiring for embed"
```

---

### Task 7: `llm.openCostLedger` and `llm.costReport`

**Files:**
- Create: `packages/tasks-llm/src/openCostLedger.ts`
- Create: `packages/tasks-llm/src/costReport.ts`
- Modify: `packages/tasks-llm/src/types.ts`
- Create: `packages/tasks-llm/test/costReport.test.ts`
- Create: `packages/tasks-llm/test/openCostLedger.test.ts`

**Interfaces:**
- Consumes: `CostLedgerPort`, `CostRecord`, `ledgerKey`, `defaultCostLedgerPort` (Task 3); `LLM_RETRY` (existing).
- Produces:
  - `interface CostLedger { ledgerId: string }` (types.ts)
  - `interface CostReportInput { ledger: string; close?: boolean }`
  - `interface CostReportLine { task: string; model: string; calls: number; inputTokens: number; outputTokens: number; estimatedCostUsd?: number }`
  - `interface CostReportResult { lines: CostReportLine[]; totals: { calls: number; inputTokens: number; outputTokens: number; estimatedCostUsd?: number } }`
  - `openCostLedgerImpl(): Promise<CostLedger>`; task `llm.openCostLedger`
  - `costReportImpl(input: CostReportInput, deps?: { costLedger?: CostLedgerPort }): Promise<CostReportResult>`; task `llm.costReport`

- [ ] **Step 1: Write the failing tests.** `test/openCostLedger.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { openCostLedgerImpl } from "../src/openCostLedger.js";

describe("openCostLedgerImpl", () => {
  it("returns a fresh UUID ledger id", async () => {
    const a = await openCostLedgerImpl();
    const b = await openCostLedgerImpl();
    expect(a.ledgerId).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.ledgerId).not.toBe(b.ledgerId);
  });
});
```

`test/costReport.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { costReportImpl } from "../src/costReport.js";
import type { CostLedgerPort } from "../src/costLedger.js";

const rec = (task: string, model: string, inTok?: number, outTok?: number, cost?: number) =>
  JSON.stringify({ task, model, inputTokens: inTok, outputTokens: outTok, estimatedCostUsd: cost, at: "2026-08-03T00:00:00Z" });

function portWith(items: string[]) {
  const deleted: string[][] = [];
  const port: CostLedgerPort = {
    listPush: async () => items.length,
    listRange: async () => items,
    del: async (keys) => {
      deleted.push(keys);
      return keys.length;
    },
  };
  return { port, deleted };
}

describe("costReportImpl", () => {
  it("aggregates per (task, model) and totals", async () => {
    const { port } = portWith([
      rec("llm.complete", "anthropic/claude-opus-4-8", 100, 10, 0.00075),
      rec("llm.complete", "anthropic/claude-opus-4-8", 200, 20, 0.0015),
      rec("llm.classify", "anthropic/claude-haiku-4-5", 50, 5, 0.000075),
    ]);
    const res = await costReportImpl({ ledger: "L1" }, { costLedger: port });
    expect(res.lines).toHaveLength(2);
    const complete = res.lines.find((l) => l.task === "llm.complete")!;
    expect(complete).toEqual({
      task: "llm.complete",
      model: "anthropic/claude-opus-4-8",
      calls: 2,
      inputTokens: 300,
      outputTokens: 30,
      estimatedCostUsd: 0.00225,
    });
    expect(res.totals.calls).toBe(3);
    expect(res.totals.inputTokens).toBe(350);
    expect(res.totals.estimatedCostUsd).toBeCloseTo(0.002325, 10);
  });

  it("keeps totals cost undefined only when no record priced", async () => {
    const { port } = portWith([rec("llm.complete", "my/gateway", 10, 1, undefined)]);
    const res = await costReportImpl({ ledger: "L1" }, { costLedger: port });
    expect(res.lines[0]!.estimatedCostUsd).toBeUndefined();
    expect(res.totals.estimatedCostUsd).toBeUndefined();
  });

  it("skips malformed records with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { port } = portWith(["{broken", rec("llm.complete", "m", 1, 1, 0.1)]);
    const res = await costReportImpl({ ledger: "L1" }, { costLedger: port });
    expect(res.totals.calls).toBe(1);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("deletes the ledger key when close is set", async () => {
    const { port, deleted } = portWith([rec("llm.complete", "m", 1, 1, 0.1)]);
    await costReportImpl({ ledger: "L1", close: true }, { costLedger: port });
    expect(deleted).toEqual([["llm:cost:L1"]]);
  });

  it("returns an empty report for an unknown/expired ledger", async () => {
    const { port } = portWith([]);
    const res = await costReportImpl({ ledger: "nope" }, { costLedger: port });
    expect(res.lines).toEqual([]);
    expect(res.totals).toEqual({
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: undefined,
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-llm test costReport openCostLedger`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement.** In `src/types.ts`, add:

```ts
/** Handle returned by llm.openCostLedger. */
export interface CostLedger {
  ledgerId: string;
}

export interface CostReportInput {
  /** The ledger id records were appended under. */
  ledger: string;
  /** Delete the ledger after reading (default false — the TTL cleans up otherwise). */
  close?: boolean;
}

/** Aggregated cost line: all calls of one task with one model. */
export interface CostReportLine {
  task: string;
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** Sum of the priced records; undefined when none priced. */
  estimatedCostUsd?: number;
}

export interface CostReportResult {
  lines: CostReportLine[];
  totals: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd?: number;
  };
}
```

Create `src/openCostLedger.ts`:

```ts
import { randomUUID } from "node:crypto";
import { task } from "@renderinc/sdk/workflows";
import { LLM_RETRY } from "./retry.js";
import type { CostLedger } from "./types.js";

/**
 * Raw implementation of llm.openCostLedger — mint a run-scoped cost-ledger id.
 * It is a task (not a helper) so the id is memoized by the durable checkpoint
 * cache: a workflow replay reuses the same id instead of minting a new one.
 */
export async function openCostLedgerImpl(): Promise<CostLedger> {
  return { ledgerId: randomUUID() };
}

/** Mint a replay-stable cost-ledger id for this run. */
export const openCostLedger = task(
  { name: "llm.openCostLedger", retry: LLM_RETRY },
  openCostLedgerImpl,
);
```

Create `src/costReport.ts`:

```ts
import { task } from "@renderinc/sdk/workflows";
import {
  defaultCostLedgerPort,
  ledgerKey,
  type CostLedgerPort,
  type CostRecord,
} from "./costLedger.js";
import { LLM_RETRY } from "./retry.js";
import type { CostReportInput, CostReportLine, CostReportResult } from "./types.js";

export interface CostReportDeps {
  costLedger?: CostLedgerPort;
}

/**
 * Raw implementation of llm.costReport — read a run's cost ledger and aggregate
 * per (task, model). Estimates, not invoices: records are appended best-effort
 * and only priced for models known to the pricing table.
 */
export async function costReportImpl(
  input: CostReportInput,
  deps: CostReportDeps = {},
): Promise<CostReportResult> {
  const port = deps.costLedger ?? defaultCostLedgerPort();
  const key = ledgerKey(input.ledger);
  const raw = await port.listRange(key);

  const byLine = new Map<string, CostReportLine>();
  let skipped = 0;
  for (const item of raw) {
    let rec: CostRecord;
    try {
      rec = JSON.parse(item) as CostRecord;
    } catch {
      skipped++;
      continue;
    }
    if (typeof rec?.task !== "string" || typeof rec?.model !== "string") {
      skipped++;
      continue;
    }
    const k = `${rec.task} ${rec.model}`;
    const line =
      byLine.get(k) ??
      ({ task: rec.task, model: rec.model, calls: 0, inputTokens: 0, outputTokens: 0 } as CostReportLine);
    line.calls += 1;
    line.inputTokens += rec.inputTokens ?? 0;
    line.outputTokens += rec.outputTokens ?? 0;
    if (rec.estimatedCostUsd !== undefined) {
      line.estimatedCostUsd = (line.estimatedCostUsd ?? 0) + rec.estimatedCostUsd;
    }
    byLine.set(k, line);
  }
  if (skipped > 0) {
    console.warn(`llm.costReport: skipped ${skipped} malformed ledger record(s)`);
  }

  const lines = [...byLine.values()];
  const totals = lines.reduce<CostReportResult["totals"]>(
    (t, l) => ({
      calls: t.calls + l.calls,
      inputTokens: t.inputTokens + l.inputTokens,
      outputTokens: t.outputTokens + l.outputTokens,
      estimatedCostUsd:
        l.estimatedCostUsd === undefined
          ? t.estimatedCostUsd
          : (t.estimatedCostUsd ?? 0) + l.estimatedCostUsd,
    }),
    { calls: 0, inputTokens: 0, outputTokens: 0, estimatedCostUsd: undefined },
  );

  if (input.close) await port.del([key]);
  return { lines, totals };
}

/** Read (and optionally close) a run's cost ledger: per-(task, model) lines + totals. */
export const costReport = task({ name: "llm.costReport", retry: LLM_RETRY }, costReportImpl);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-llm test && pnpm -C packages/tasks-llm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-llm
git commit -m "feat(tasks-llm): llm.openCostLedger + llm.costReport"
```

---

### Task 8: `withLedger` helper + index exports

**Files:**
- Create: `packages/tasks-llm/src/withLedger.ts`
- Create: `packages/tasks-llm/test/withLedger.test.ts`
- Modify: `packages/tasks-llm/src/index.ts`

**Interfaces:**
- Consumes: all wrapped tasks + `CostLedger` type.
- Produces: `withLedger(ledgerOrId: string | CostLedger)` → `{ ledgerId, classify, summarize, complete, extract, chatTurn, moderate, translate, rerank, embed, costReport }` where each member calls the wrapped task with `ledger` pre-filled (pure input currying — no re-registration).

- [ ] **Step 1: Write the failing test** — `test/withLedger.test.ts`. Testing the currying without hitting real tasks: `withLedger` is pure over its inputs, so test the exposed `ledgerId` resolution and that the curried input reaches the underlying task. The underlying tasks are module imports; test via the impl seam by asserting on the object shape and `ledgerId`, plus one call-through using a stubbed task via `vi.mock`:

```ts
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/classify.js", () => ({
  classify: vi.fn(async (input: unknown) => ({ echoed: input })),
}));

import { withLedger } from "../src/withLedger.js";
import { classify } from "../src/classify.js";

describe("withLedger", () => {
  it("accepts a bare string id", () => {
    expect(withLedger("L1").ledgerId).toBe("L1");
  });
  it("accepts a CostLedger handle", () => {
    expect(withLedger({ ledgerId: "L2" }).ledgerId).toBe("L2");
  });
  it("curries the ledger into task inputs and passes everything else through", async () => {
    const $llm = withLedger("L1");
    await $llm.classify({ text: "t", labels: [{ name: "bug" }] });
    expect(vi.mocked(classify)).toHaveBeenCalledWith({
      text: "t",
      labels: [{ name: "bug" }],
      ledger: "L1",
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm -C packages/tasks-llm test withLedger`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement.** Create `src/withLedger.ts`:

```ts
import { chatTurn } from "./chatTurn.js";
import { classify } from "./classify.js";
import { complete } from "./complete.js";
import { costReport } from "./costReport.js";
import { embed } from "./embed.js";
import { extract } from "./extract.js";
import { moderate } from "./moderate.js";
import { rerank } from "./rerank.js";
import { summarize } from "./summarize.js";
import { translate } from "./translate.js";
import type {
  ChatTurnInput,
  ClassifyInput,
  CompleteInput,
  CostLedger,
  EmbedInput,
  ExtractInput,
  ModerateInput,
  RerankInput,
  SummarizeInput,
  TranslateInput,
} from "./types.js";

type NoLedger<T> = Omit<T, "ledger">;

/**
 * Ergonomic binding: the same registered llm.* tasks with `ledger` pre-filled
 * via input currying. Pure — no re-registration, no new task names, safe to
 * call from workflow orchestrator code (no clocks, no randomness).
 */
export function withLedger(ledgerOrId: string | CostLedger) {
  const ledger = typeof ledgerOrId === "string" ? ledgerOrId : ledgerOrId.ledgerId;
  return {
    /** The bound ledger id — forward this to composing tasks (e.g. agent.loop). */
    ledgerId: ledger,
    classify: (input: NoLedger<ClassifyInput>) => classify({ ...input, ledger }),
    summarize: (input: NoLedger<SummarizeInput>) => summarize({ ...input, ledger }),
    complete: (input: NoLedger<CompleteInput>) => complete({ ...input, ledger }),
    extract: (input: NoLedger<ExtractInput>) => extract({ ...input, ledger }),
    chatTurn: (input: NoLedger<ChatTurnInput>) => chatTurn({ ...input, ledger }),
    moderate: (input: NoLedger<ModerateInput>) => moderate({ ...input, ledger }),
    translate: (input: NoLedger<TranslateInput>) => translate({ ...input, ledger }),
    rerank: (input: NoLedger<RerankInput>) => rerank({ ...input, ledger }),
    embed: (input: NoLedger<EmbedInput>) => embed({ ...input, ledger }),
    costReport: (input?: { close?: boolean }) => costReport({ ledger, close: input?.close }),
  };
}
```

In `src/index.ts`, add (alongside the existing export style, and mention the new tasks in the header comment):

```ts
export { openCostLedger, openCostLedgerImpl } from "./openCostLedger.js";
export { costReport, costReportImpl, type CostReportDeps } from "./costReport.js";
export { withLedger } from "./withLedger.js";
export {
  DEFAULT_LEDGER_TTL_SECONDS,
  defaultCostLedgerPort,
  finishUsage,
  ledgerKey,
  ledgerTtlSeconds,
  resetSharedLedgerPort,
  resolveLedgerPort,
  type CostLedgerPort,
  type CostRecord,
} from "./costLedger.js";
export {
  DEFAULT_PRICING,
  estimateCostUsd,
  getPricing,
  type ModelPricing,
} from "./pricing.js";
```

(Check `index.ts` also re-exports the types file wholesale — if it does `export * from "./types.js"`, the new DTO types are already covered; otherwise add them.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-llm test && pnpm -C packages/tasks-llm typecheck && pnpm -C packages/tasks-llm build`
Expected: PASS (build catches any export slip; the existing `subpathIsolation.test.ts` must still pass — costLedger imports ioredis at module top, which is fine because no client is constructed at import).

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-llm
git commit -m "feat(tasks-llm): withLedger binding + export cost-ledger surface"
```

---

### Task 9: `tasks-agent` ledger forwarding

**Files:**
- Modify: `packages/tasks-agent/src/types.ts` (`ledger?: string` on `LoopInput`, `StepInput`, `PlanInput`, `ReflectInput`, `RouteInput`, `CompressHistoryInput`)
- Modify: `packages/tasks-agent/src/loop.ts`, `src/step.ts`, `src/plan.ts`, `src/reflect.ts`, `src/route.ts`, `src/compressHistory.ts`
- Modify: `packages/tasks-agent/test/loop.test.ts`, `test/step.test.ts`, `test/compressHistory.test.ts`, `test/route.test.ts`

**Interfaces:**
- Consumes: `CompleteInput.ledger` (Task 5) — tasks-agent's reasoning deps are typed `(input: CompleteInput) => Promise<CompleteResult>`, so the field flows through the existing seam.
- Produces: the composition contract — `agent.loop({ ledger })` results in every underlying llm call carrying that ledger id.

- [ ] **Step 1: Write the failing tests.** In `test/loop.test.ts`, add (using the file's existing fake-deps helpers):

```ts
it("forwards the ledger id into every step call", async () => {
  const seen: Array<string | undefined> = [];
  const deps = {
    step: async (input: StepInput) => {
      seen.push(input.ledger);
      return { action: { type: "final", answer: "done" } } as StepResult;
    },
    tools: {},
  };
  await loopImpl({ goal: "g", ledger: "L1" }, deps as AgentDeps);
  expect(seen).toEqual(["L1"]);
});
```

(Adapt the fake `step` return to the file's existing `StepResult` shape — match how the existing tests build a "final" step result.) In `test/step.test.ts` (and equivalents for route/compressHistory), add:

```ts
it("forwards the ledger id into the llm call", async () => {
  const seen: Array<string | undefined> = [];
  const deps = {
    complete: async (input: CompleteInput) => {
      seen.push(input.ledger);
      return { text: '{"type":"final","answer":"ok"}', model: "m" } as CompleteResult;
    },
  };
  await stepImpl({ goal: "g", history: [], tools: [], ledger: "L1" }, deps);
  expect(seen).toEqual(["L1"]);
});
```

(Adapt the fake's returned `text` to what each impl parses — reuse each test file's existing fake output.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C packages/tasks-agent test`
Expected: FAIL — `ledger` not a known field.

- [ ] **Step 3: Implement.** In `src/types.ts`, add to each of `LoopInput`, `StepInput`, `PlanInput`, `ReflectInput`, `RouteInput`, `CompressHistoryInput`:

```ts
  /** Cost-ledger id, forwarded to every underlying llm call (see llm.costReport). */
  ledger?: string;
```

In `src/loop.ts`, add `ledger: input.ledger,` to the object literal passed to `deps.step({ ... })`. In each of `step.ts`, `plan.ts`, `reflect.ts`, `route.ts`, `compressHistory.ts`, add `ledger: input.ledger,` to the object literal passed to the llm call (`deps.complete({ ... })` or the file's equivalent seam — one line per file, no other changes).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm -C packages/tasks-agent test && pnpm -C packages/tasks-agent typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-agent
git commit -m "feat(tasks-agent): forward cost-ledger id through loop/step/plan/reflect/route/compressHistory"
```

---

### Task 10: Docs, env contract, ADR, full gate

**Files:**
- Modify: `packages/tasks-llm/README.md`
- Modify: `packages/tasks-render-kv/README.md` (only if Task 1 left anything out)
- Modify: `packages/tasks-agent/README.md` (one paragraph: ledger forwarding)
- Modify: `examples/issue-triage/.env.example`, `examples/deep-research/.env.example` (commented optional vars only — example *code* stays untouched per spec)
- Create: `docs/adr/0027-run-scoped-llm-cost-ledger.md`
- Modify: `docs/adr/README.md` (index row)

- [ ] **Step 1: tasks-llm README.** Add a "Cost tracking" section documenting: the `ledger` input field on every task; `llm.openCostLedger` / `llm.costReport` / `withLedger` with the canonical example below; env contract additions (`LLM_PRICING` optional JSON override; `LLM_COST_LEDGER_TTL_SECONDS` optional, default 172800; `REDIS_URL` required **only when** a ledger is used); semantics: estimates not invoices, best-effort appends (KV outage drops lines, never fails or re-bills a task), retried attempts each append (actual spend visible), unknown models report tokens with cost undefined; and the composition rule: **a task that composes llm tasks accepts `ledger` and forwards it** (pointing at tasks-agent as the reference implementation).

```ts
const ledger = await llm.openCostLedger();
const $llm = llm.withLedger(ledger);

const labels = await $llm.classify({ text, labels: LABELS });
const run = await agent.loop({ goal, ledger: ledger.ledgerId });

const cost = await $llm.costReport({ close: true });
// cost.lines  → [{ task: "llm.classify", model, calls, inputTokens, outputTokens, estimatedCostUsd }, ...]
// cost.totals → { calls, inputTokens, outputTokens, estimatedCostUsd }
```

- [ ] **Step 2: .env.example additions** — append to both examples' `.env.example`:

```bash
# Optional — LLM cost tracking (see packages/tasks-llm/README.md#cost-tracking)
# REDIS_URL=redis://...            # required only when passing a `ledger` to llm tasks
# LLM_PRICING={"my/model":{"inputUsdPerMTok":1,"outputUsdPerMTok":2}}
# LLM_COST_LEDGER_TTL_SECONDS=172800
```

- [ ] **Step 3: ADR.** Copy `docs/adr/0000-adr-template.md` to `docs/adr/0027-run-scoped-llm-cost-ledger.md`. Content (~half page): **Context** — users need per-run cost breakdown/totals across composed LLM tasks; the SDK exposes no run identity to tasks and deps can't cross task boundaries. **Decision** — run-scoped ledger on Render KV: correlation id travels in task inputs (`ledger?: string`), leaf tasks append records best-effort (a cost write must never trigger a durable retry that re-bills a provider call), `tasks-llm` declares a minimal structural `CostLedgerPort` (agent.memory pattern) but deviates by self-wiring a lazy `REDIS_URL` default (safe because the ledger fails loudly pre-spend on misconfiguration instead of silently losing data); pricing is bundled estimates keyed by provider-prefixed model, `LLM_PRICING`-overridable, unknown models never guessed; composing packs follow "accept `ledger`, forward `ledger`". **Alternatives rejected** — result-carried usage as sole aggregation (silent undercount when composition forgets to fold), structured-log push (totals not available in-workflow), ambient collector (breaks across processes/retries). **Consequences** — retried attempts are visible in the ledger; KV outage can drop lines; future SDK run-identity support would make correlation automatic. Add the row to `docs/adr/README.md`.

- [ ] **Step 4: Full gate**

Run: `pnpm -r build && pnpm -r test && pnpm -r typecheck`
Expected: all packages PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/tasks-llm/README.md packages/tasks-render-kv/README.md packages/tasks-agent/README.md examples/*/.env.example docs/adr
git commit -m "docs: cost-ledger env contract, READMEs, ADR-0027"
```

---

## Self-review notes (already applied)

- Spec §1–§9 each map to a task: §1 usage DTO → Tasks 3–6; §2 pricing → Task 2; §3 KV list ops → Task 1; §4 ledger core → Task 3; §5 openCostLedger/costReport/withLedger → Tasks 7–8; §6 agent forwarding → Task 9; §7 docs/env → Task 10; §8 testing → embedded per task; §9 ADR → Task 10.
- Fail-close ordering refined from the spec: misconfiguration throws via `resolveLedgerPort` **before** the provider call (pre-spend), and only runtime write failures are best-effort — this satisfies both "fail loudly on missing REDIS_URL" and "never re-bill for observability".
- Type names are consistent across tasks (`CostLedgerPort`, `CostRecord`, `LlmUsage`, `CostLedger`, `CostReportLine`); Task N interfaces blocks restate exact signatures for out-of-order readers.
- Verification tracker: no E2E claims — nothing gets ticked in `docs/verification-tracker.md` until someone runs this against a real KV + provider.
