import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/pipeline.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires: CLOUDFLARE_API_TOKEN + CLOUDFLARE_ZONE_ID + CLOUDFLARE_ACCOUNT_ID +
// CLOUDFLARE_KV_NAMESPACE_ID, plus EDGE_RELEASE (or pass { release }). Optional:
// SLACK_WEBHOOK_URL (unset -> the digest prints to console), EDGE_HOSTNAME +
// EDGE_DNS_CONTENT (to exercise the DNS upsert).
//
// WARNING: this PURGES a REAL Cloudflare cache and writes a REAL Workers KV
// marker (and a REAL DNS record when EDGE_HOSTNAME is set). Point it at a scratch
// zone/account/namespace — never production.
describe.skipIf(!process.env.RUN_LIVE)("edge-ops (live)", () => {
  it("purges the cache, stamps a KV marker, reads it back, and digests to Slack", async () => {
    const markedAt = new Date().toISOString();
    const res = await run.func(localCtx(), { release: `test-${Date.now()}`, markedAt });

    expect(typeof res.release).toBe("string");
    expect(res.purged).toBe(true);
    expect(res.kvStored).toBe(true);
    // The KV read-back must equal the deterministic marker we wrote.
    expect(res.kvReadBack).toBe(JSON.stringify({ release: res.release, markedAt }));
    expect(typeof res.alerted).toBe("boolean");
  }, 120_000);
});
