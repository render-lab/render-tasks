import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { migrateImpl, upsertImpl, queryImpl } from "@render-lab/tasks-render-postgres";
import { lockImpl, unlockImpl, incrImpl } from "@render-lab/tasks-render-kv";
import { summarizeImpl } from "@render-lab/tasks-llm";
import { fetchUrlImpl } from "@render-lab/tasks-scrape";

// Tier 1: composition test. Wires the package *impls* together with fakes
// injected at each boundary — no network, no Postgres, no Redis, no LLM key.
// Proves the data flows: bootstrap table -> lock -> fetch -> summarize -> upsert
// (the summary reaches the row) -> incr -> unlock; and that a lost lock skips.

describe("batch-pipeline composition", () => {
  it("fetches, summarizes, and upserts an item under a KV lock", async () => {
    // 1) Bootstrap the table. Fake Postgres port: SELECT returns no applied rows,
    //    so the migration is pending and applied via a batch.
    const dbQuery = vi.fn(async () => ({ rows: [], rowCount: 0 }));
    const dbBatch = vi.fn(async () => ({ rowCounts: [0, 1] }));
    const migrated = await migrateImpl(
      fakeCtx(),
      { migrations: [{ name: "001_documents", sql: "CREATE TABLE IF NOT EXISTS documents ()" }] },
      { db: {
        query: dbQuery,
        batch: dbBatch,
        withMigrationLock: (work) => work({ query: dbQuery, batch: dbBatch }),
      } },
    );
    expect(migrated.applied).toEqual(["001_documents"]);

    // 2) Acquire the lock (SET NX EX).
    const setNx = vi.fn(async () => true);
    const acquired = await lockImpl(
      fakeCtx(),
      { key: "batch:lock:doc-1", token: "t1", ttlSeconds: 300 },
      { kv: { setNx } as any },
    );
    expect(acquired).toEqual({ acquired: true });
    expect(setNx).toHaveBeenCalledWith("batch:lock:doc-1", "t1", 300);

    // 3) Fetch the URL through a fake scrape port.
    const fetched = await fetchUrlImpl(
      fakeCtx(),
      { url: "https://example.com" },
      {
        scrape: {
          fetch: async () => ({
            url: "https://example.com",
            status: 200,
            ok: true,
            contentType: "text/html",
            body: "A long page body worth summarizing.",
          }),
        },
      },
    );
    expect(fetched.ok).toBe(true);

    // 4) Summarize with a fake LLM chat.
    const summarized = await summarizeImpl(
      fakeCtx(),
      { text: fetched.body, maxWords: 80 },
      {
        chat: async () => ({
          text: "  A concise summary of the page.  ",
          model: "test/model",
          provider: "anthropic",
        }),
      },
    );
    expect(summarized.summary).toBe("A concise summary of the page.");

    // 5) Upsert the row — the summary must reach the parameterized values.
    const upsertQuery = vi.fn(async () => ({ rows: [], rowCount: 1 }));
    const upserted = await upsertImpl(
      fakeCtx(),
      {
        table: "documents",
        rows: [
          {
            id: "doc-1",
            url: "https://example.com",
            summary: summarized.summary,
            words: summarized.summary.split(/\s+/).filter(Boolean).length,
          },
        ],
        conflictColumns: ["id"],
        updateColumns: ["url", "summary", "words"],
      },
      { db: { query: upsertQuery, batch: dbBatch } },
    );
    expect(upserted).toEqual({ rowCount: 1 });
    const [sql, values] = upsertQuery.mock.calls[0]!;
    expect(sql).toContain("INSERT INTO documents");
    expect(sql).toContain("ON CONFLICT (id) DO UPDATE SET");
    expect(values).toContain("A concise summary of the page.");

    // 6) Bump the processed counter, then release the lock.
    const incrBy = vi.fn(async () => 1);
    expect(await incrImpl(fakeCtx(), { key: "batch:processed" }, { kv: { incrBy } as any })).toEqual({ value: 1 });
    expect(incrBy).toHaveBeenCalledWith("batch:processed", 1);

    const delIfEquals = vi.fn(async () => true);
    expect(
      await unlockImpl(fakeCtx(), { key: "batch:lock:doc-1", token: "t1" }, { kv: { delIfEquals } as any }),
    ).toEqual({ released: true });
    expect(delIfEquals).toHaveBeenCalledWith("batch:lock:doc-1", "t1");
  });

  it("skips an item when the lock is already held", async () => {
    const res = await lockImpl(
      fakeCtx(),
      { key: "batch:lock:doc-1", token: "t2", ttlSeconds: 300 },
      { kv: { setNx: async () => false } as any },
    );
    expect(res).toEqual({ acquired: false });
  });

  it("reads the row count back with a query", async () => {
    const dbQuery = vi.fn(async () => ({ rows: [{ n: 3 }], rowCount: 1 }));
    const res = await queryImpl(
      fakeCtx(),
      { sql: "SELECT count(*)::int AS n FROM documents" },
      { db: { query: dbQuery, batch: async () => ({ rowCounts: [] }) } },
    );
    expect(res.rows[0]).toEqual({ n: 3 });
  });
});
