import { randomUUID } from "node:crypto";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { migrate, upsert, query } from "@render-lab/tasks-render-postgres";
import { lock, unlock, incr } from "@render-lab/tasks-render-kv";
import { summarize } from "@render-lab/tasks-llm";
import { fetchUrl } from "@render-lab/tasks-scrape";
import { loadConfig, type BatchInput } from "./config.js";

/** Per-item outcome. */
export interface ItemOutcome {
  id: string;
  status: "summarized" | "skipped" | "failed";
}

export interface BatchRunResult {
  /** Items summarized + persisted this run. */
  processed: number;
  /** Items skipped because another run already held their lock. */
  skipped: number;
  /** Items whose fetch failed (non-2xx). */
  failed: number;
  /** Total rows in the table after this run (read back from Postgres). */
  total: number;
  items: ItemOutcome[];
}

/**
 * batch.run — a stateful fan-out pipeline on Render's own primitives.
 *
 * It bootstraps its table (idempotent `postgres.migrate`), then processes each
 * item under a `kv.lock` so two concurrent runs never double-work an id: fetch
 * the URL (`scrape.fetch`), summarize it (`llm.summarize`), persist the row
 * (`postgres.upsert`), and bump a `kv.incr` counter — releasing the lock in a
 * `finally`. Finally it reads the row count back with `postgres.query`. Every
 * `await` is a durable chained run with that package's own retry policy.
 */
export const run = task(
  { name: "batch.run" },
  async function run(ctx: TaskContext, input: BatchInput = {}): Promise<BatchRunResult> {
    const cfg = loadConfig(input);

    // 1) Bootstrap the table — ledger-tracked, so re-runs are a no-op.
    await ctx.run(migrate, {
      migrations: [
        {
          name: "001_documents",
          sql:
            `CREATE TABLE IF NOT EXISTS ${cfg.table} ` +
            `(id text PRIMARY KEY, url text NOT NULL, summary text, words integer, ` +
            `updated_at timestamptz NOT NULL DEFAULT now())`,
        },
      ],
    });

    // 2) Fan out. Each item is processed under a distributed lock (dedupe).
    const items = await Promise.all(
      cfg.items.map(async (item): Promise<ItemOutcome> => {
        const token = randomUUID();
        const key = `batch:lock:${item.id}`;
        const { acquired } = await ctx.run(lock, { key, token, ttlSeconds: cfg.lockTtlSeconds });
        if (!acquired) return { id: item.id, status: "skipped" };

        try {
          const res = await ctx.run(fetchUrl, { url: item.url });
          if (!res.ok) return { id: item.id, status: "failed" };

          const { summary } = await ctx.run(summarize, {
            text: res.body.slice(0, 8_000),
            maxWords: cfg.maxWords,
            model: cfg.model,
          });

          await ctx.run(upsert, {
            table: cfg.table,
            rows: [
              {
                id: item.id,
                url: item.url,
                summary,
                words: summary.split(/\s+/).filter(Boolean).length,
              },
            ],
            conflictColumns: ["id"],
            updateColumns: ["url", "summary", "words"],
          });
          await ctx.run(incr, { key: "batch:processed" });

          return { id: item.id, status: "summarized" };
        } finally {
          await ctx.run(unlock, { key, token });
        }
      }),
    );

    // 3) Read the row count back — proof the writes landed.
    const { rows } = await ctx.run(query, { sql: `SELECT count(*)::int AS n FROM ${cfg.table}` });
    const total = Number((rows[0] as { n?: number } | undefined)?.n ?? 0);

    return {
      processed: items.filter((i) => i.status === "summarized").length,
      skipped: items.filter((i) => i.status === "skipped").length,
      failed: items.filter((i) => i.status === "failed").length,
      total,
      items,
    };
  },
);
