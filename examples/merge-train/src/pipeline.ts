import { randomUUID } from "node:crypto";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  listMergeRequests,
  getMergeRequest,
  mergeWhenGreen,
  comment,
} from "@render-lab/tasks-gitlab";
import { lock, unlock } from "@render-lab/tasks-render-kv";
import { postMessage as slackPost } from "@render-lab/tasks-slack";
import { loadConfig, type MergeTrainConfig, type MergeTrainInput } from "./config.js";

/** Per-MR outcome for this run. */
export interface MergeOutcome {
  iid: number;
  /**
   * - `merged`  — checks were green; the MR was merged this run.
   * - `skipped` — another run held the lock, or the MR was no longer opened.
   * - `pending` — checks not yet resolved (sweep only; the durable re-poll is the next run).
   * - `failing` — checks failed; a human should look (sweep only).
   */
  status: "merged" | "skipped" | "pending" | "failing";
  webUrl: string;
  /** GitLab merge state ("merged") when status is `merged`. */
  state?: string;
}

export interface MergeTrainRunResult {
  project: string;
  /** MRs merged this run. */
  merged: number;
  /** MRs skipped (lock held elsewhere, or not opened). */
  skipped: number;
  /** MRs whose checks are still pending (sweep only). */
  pending: number;
  /** MRs whose checks failed (sweep only). */
  failing: number;
  /** The advisory label filter in effect, if any (echoed for observability). */
  labelFilter: string | null;
  /** Per-MR detail. */
  details: MergeOutcome[];
}

/**
 * Try to merge one MR, guarded by a KV lock so two concurrent triggers never
 * double-merge the same MR. Acquire `mergeTrain:<project>:<iid>` (unique token);
 * if it's held elsewhere, skip. Otherwise fetch the MR, `gitlab.mergeWhenGreen`
 * (durable — it throws to re-poll while the pipeline is pending, and throws a
 * distinct error on failing checks), then comment + notify Slack on success. The
 * lock is always released in a `finally`, even when mergeWhenGreen throws.
 */
async function attemptMerge(
  ctx: TaskContext,
  cfg: MergeTrainConfig,
  iid: number,
): Promise<MergeOutcome> {
  const token = randomUUID();
  const key = `mergeTrain:${cfg.project}:${iid}`;
  const { acquired } = await ctx.run(lock, { key, token, ttlSeconds: cfg.lockTtlSeconds });
  if (!acquired) return { iid, status: "skipped", webUrl: "" };

  try {
    const mr = await ctx.run(getMergeRequest, { project: cfg.project, iid });
    // Someone merged/closed it out from under us between listing and locking.
    if (mr.state !== "opened") return { iid, status: "skipped", webUrl: mr.webUrl };

    // Durable wait: throws to re-poll while pending, throws distinctly on failing.
    const result = await ctx.run(mergeWhenGreen, { project: cfg.project, iid });

    await ctx.run(comment, {
      project: cfg.project,
      kind: "merge_request",
      iid,
      body: "merged by merge-train",
    });
    await ctx.run(slackPost, {
      text: `Merged !${iid} — ${mr.title}`,
      title: "Merge train",
      context: [`Project: ${cfg.project}`, `MR: !${iid}`, `Branch: ${mr.sourceBranch} → ${mr.targetBranch}`],
      markdown: `Merged <${mr.webUrl}|!${iid} ${mr.title}>`,
      channel: cfg.slackChannel,
    });

    return { iid, status: "merged", webUrl: mr.webUrl, state: result.state };
  } finally {
    await ctx.run(unlock, { key, token });
  }
}

/**
 * mergeTrain.run — a GitLab merge train. Merges green MRs one at a time, each
 * behind a KV lock so two triggers (a webhook and the cron sweep) never
 * double-merge, and notifies Slack per merge.
 *
 * Targeting: a single MR when `mrIid` is given (the webhook path — the durable
 * mergeWhenGreen throw propagates so the whole run re-polls until the MR is
 * green), otherwise a sweep of every opened MR (the cron path — a pending/failing
 * MR is recorded and the sweep continues rather than wedging). Every `await` on a
 * package task is a durable chained run with that package's own retry policy.
 */
export const run = task(
  { name: "mergeTrain.run" },
  async function run(ctx: TaskContext, input: MergeTrainInput = {}): Promise<MergeTrainRunResult> {
    const cfg = loadConfig(input);

    const targets =
      cfg.mrIid !== undefined
        ? [cfg.mrIid]
        : (await ctx.run(listMergeRequests, { project: cfg.project, state: "opened" })).map((mr) => mr.iid);

    const details: MergeOutcome[] = [];
    for (const iid of targets) {
      try {
        details.push(await attemptMerge(ctx, cfg, iid));
      } catch (err) {
        // mergeWhenGreen threw: "checks pending" (durable re-poll) or "checks failing".
        // For an explicit single target, propagate so the durable retry re-polls
        // this run until the MR is green. For a sweep, record and move on.
        if (cfg.mrIid !== undefined) throw err;
        const message = err instanceof Error ? err.message : String(err);
        const status: MergeOutcome["status"] = message.includes("failing") ? "failing" : "pending";
        details.push({ iid, status, webUrl: "" });
      }
    }

    return {
      project: cfg.project,
      merged: details.filter((d) => d.status === "merged").length,
      skipped: details.filter((d) => d.status === "skipped").length,
      pending: details.filter((d) => d.status === "pending").length,
      failing: details.filter((d) => d.status === "failing").length,
      labelFilter: cfg.label ?? null,
      details,
    };
  },
);
