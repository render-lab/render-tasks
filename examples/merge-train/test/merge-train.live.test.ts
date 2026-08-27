import { localCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { run } from "../src/pipeline.js";

// Tier 2: live integration test. Opt-in only — gated behind RUN_LIVE=1 and real
// secrets, run via `pnpm test:live`. Never gates `pnpm -r test` (ADR-0010).
//
// Requires: GITLAB_TOKEN (+ optional GITLAB_URL for self-hosted), a scratch
// project + MR (MERGE_PROJECT + MERGE_MR_IID), and REDIS_URL for the KV lock.
// Optional: SLACK_WEBHOOK_URL (unset -> the merge notice prints to console).
//
// WARNING: this performs a REAL merge of the target MR (and comments on it). Point
// it at a scratch project/MR you can safely merge, never a real one.
describe.skipIf(!process.env.RUN_LIVE)("merge-train (live)", () => {
  it("merges a real green MR under a KV lock and notifies Slack", async () => {
    const res = await run.func(localCtx(), {});

    expect(typeof res.project).toBe("string");
    expect(typeof res.merged).toBe("number");
    expect(typeof res.skipped).toBe("number");
    expect(res.details.length).toBe(
      res.merged + res.skipped + res.pending + res.failing,
    );
    for (const d of res.details) {
      expect(typeof d.iid).toBe("number");
      expect(["merged", "skipped", "pending", "failing"]).toContain(d.status);
    }
  }, 120_000);
});
