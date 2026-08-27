import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  purgeCache,
  listDnsRecords,
  dnsUpsert,
  workersKvPut,
  workersKvGet,
} from "@render-lab/tasks-cloudflare";
import { postMessage as slackPost } from "@render-lab/tasks-slack";
import { loadConfig, deployMarker, type EdgeInput } from "./config.js";

export interface EdgeRunResult {
  /** The release/tag this run rolled out. */
  release: string;
  /** true if the CDN cache purge succeeded. */
  purged: boolean;
  /** Cloudflare record id of the ensured DNS record, if a hostname was given. */
  dnsRecordId?: string;
  /** true if the deploy marker was written to Workers KV. */
  kvStored: boolean;
  /** The marker value read back from KV (proof the write landed), or null. */
  kvReadBack: string | null;
  /** true if the Slack digest was delivered (false if it fell back to console). */
  alerted: boolean;
}

/**
 * edge.deploy — the demo workflow. A handful of `await`s composing two task
 * packages to roll a release out to the edge: purge the CDN cache, ensure the
 * release's DNS record, stamp a deploy marker into Workers KV and read it back,
 * then post one digest to Slack. Every `await` on a package task is a durable
 * chained run with that package's own retry policy, visible in the dashboard.
 */
export const run = task(
  { name: "edge.deploy" },
  async function run(ctx: TaskContext, input: EdgeInput = {}): Promise<EdgeRunResult> {
    const cfg = loadConfig(input);

    // 1) Purge the CDN cache — specific URLs if given, else the whole zone.
    const purge =
      cfg.purgeUrls.length > 0
        ? await ctx.run(purgeCache, { files: cfg.purgeUrls })
        : await ctx.run(purgeCache, { everything: true });

    // 2) Ensure the release's DNS record (only when a hostname is configured).
    //    List first so the current records are a visible chained run, then upsert
    //    idempotently (find by name+type, create-or-update).
    let dnsRecordId: string | undefined;
    if (cfg.hostname && cfg.dnsContent) {
      await ctx.run(listDnsRecords, { type: cfg.dnsType, name: cfg.hostname });
      const record = await ctx.run(dnsUpsert, {
        type: cfg.dnsType,
        name: cfg.hostname,
        content: cfg.dnsContent,
      });
      dnsRecordId = record.recordId;
    }

    // 3) Stamp a deterministic deploy marker into Workers KV, then read it back.
    const key = `deploy:${cfg.release}`;
    const marker = deployMarker(cfg.release, cfg.markedAt);
    const { stored } = await ctx.run(workersKvPut, { key, value: marker });
    const { value: kvReadBack } = await ctx.run(workersKvGet, { key });

    // 4) Post one digest to Slack.
    const lines = [
      `Release: ${cfg.release}`,
      cfg.purgeUrls.length > 0
        ? `Purged: ${cfg.purgeUrls.length} URL(s)`
        : "Purged: entire zone",
      cfg.hostname ? `DNS: ${cfg.hostname} -> ${cfg.dnsContent}` : "DNS: unchanged",
      `KV marker: ${key}`,
    ];
    const { delivered } = await ctx.run(slackPost, {
      text: `Edge release ${cfg.release} shipped`,
      title: "Edge release",
      context: [
        `Release: ${cfg.release}`,
        cfg.hostname ? `Host: ${cfg.hostname}` : "Host: (none)",
        `Marked: ${cfg.markedAt}`,
      ],
      markdown: lines.join("\n"),
      channel: cfg.slackChannel,
    });

    return {
      release: cfg.release,
      purged: purge.purged,
      dnsRecordId,
      kvStored: stored,
      kvReadBack,
      alerted: delivered,
    };
  },
);
