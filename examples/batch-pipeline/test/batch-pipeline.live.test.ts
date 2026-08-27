import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/pipeline.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires a real Render Postgres + Key Value and an LLM key:
//   DATABASE_URL   — Render Postgres connection string (private network)
//   REDIS_URL      — Render Key Value connection string (private network)
//   ANTHROPIC_API_KEY (or the LLM_* gateway vars)
// Optional: BATCH_TABLE (default "documents"), BATCH_ITEMS (JSON [{id,url}]).
//
// This CREATES a table and writes rows in your database — point it at a scratch
// Postgres/KV. It fetches the item URLs over the network.
describe.skipIf(!process.env.RUN_LIVE)("batch-pipeline (live)", () => {
  it("bootstraps, processes items under a lock, and persists summaries", async () => {
    const res = await run.func(localCtx(), {
      items: [{ id: "live-example-com", url: "https://example.com" }],
      table: process.env.BATCH_TABLE ?? "documents",
    });

    expect(res.processed + res.skipped + res.failed).toBe(1);
    expect(res.total).toBeGreaterThanOrEqual(res.processed);
    expect(res.items).toHaveLength(1);
    for (const i of res.items) {
      expect(["summarized", "skipped", "failed"]).toContain(i.status);
    }
  }, 120_000);

  it("is idempotent — a second run re-summarizes the same id without a new row", async () => {
    const first = await run.func(localCtx(), { items: [{ id: "live-idem", url: "https://example.com" }] });
    const second = await run.func(localCtx(), { items: [{ id: "live-idem", url: "https://example.com" }] });
    // Same id upserts in place: the total row count must not grow between runs.
    expect(second.total).toBe(first.total);
  }, 120_000);
});
