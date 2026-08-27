import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import {
  purgeCacheImpl,
  listDnsRecordsImpl,
  dnsUpsertImpl,
  workersKvPutImpl,
  workersKvGetImpl,
  type DnsRecord,
} from "@render-lab/tasks-cloudflare";
import { postMessageImpl } from "@render-lab/tasks-slack";
import { deployMarker } from "../src/config.js";

// Tier 1: composition test. Wires the package *impls* together with fakes
// injected at each vendor boundary — no network, no secrets. Proves the flow:
// purge -> listDnsRecords -> dnsUpsert -> workersKvPut -> workersKvGet returns
// the stored marker -> Slack digest carries the release.

describe("edge-ops composition", () => {
  it("purges, ensures DNS, stamps a KV marker read back verbatim, and digests the release", async () => {
    const release = "v1.4.2";
    const markedAt = "2026-07-11T12:00:00.000Z";
    const hostname = "app.acme.com";
    const dnsContent = "acme.onrender.com";

    // A fake Workers KV store so the put/get round-trips a real value.
    const kv = new Map<string, string>();
    const existing: DnsRecord[] = [
      { id: "rec-old", type: "CNAME", name: hostname, content: "old.onrender.com", proxied: false },
    ];

    const purgeCache = vi.fn(async (input: any) => ({ zoneId: "zone-123" }));
    const listDnsRecords = vi.fn(async (_input: any) => existing);
    const upsertDnsRecord = vi.fn(async (input: any) => ({ recordId: "rec-new", name: input.name }));
    const workersKvPut = vi.fn(async (input: any) => {
      kv.set(input.key, input.value);
      return { key: input.key };
    });
    const workersKvGet = vi.fn(async (input: any) => ({
      key: input.key,
      value: kv.has(input.key) ? kv.get(input.key)! : null,
    }));
    const deps = {
      cloudflare: { purgeCache, listDnsRecords, upsertDnsRecord, workersKvPut, workersKvGet },
    } as any;

    // 1) Purge the whole zone (no specific URLs configured).
    const purge = await purgeCacheImpl(fakeCtx(), { everything: true }, deps);
    expect(purge.purged).toBe(true);
    expect(purgeCache).toHaveBeenCalledTimes(1);
    expect(purgeCache.mock.calls[0]![0]).toEqual({ everything: true });

    // 2) List current DNS, then upsert the release's record idempotently.
    const records = await listDnsRecordsImpl(fakeCtx(), { type: "CNAME", name: hostname }, deps);
    expect(records).toEqual(existing);
    const record = await dnsUpsertImpl(
      fakeCtx(),
      { type: "CNAME", name: hostname, content: dnsContent },
      deps,
    );
    expect(record.recordId).toBe("rec-new");
    expect(upsertDnsRecord.mock.calls[0]![0].content).toBe(dnsContent);

    // 3) Stamp the deploy marker into KV, then read it back — same value.
    const key = `deploy:${release}`;
    const marker = deployMarker(release, markedAt);
    const put = await workersKvPutImpl(fakeCtx(), { key, value: marker }, deps);
    expect(put.stored).toBe(true);
    const got = await workersKvGetImpl(fakeCtx(), { key }, deps);
    expect(got.value).toBe(marker);
    expect(JSON.parse(got.value!)).toEqual({ release, markedAt });

    // 4) Post the digest to Slack with a fake webhook port; the release must
    //    reach the payload.
    const post = vi.fn(async () => true);
    const digest = await postMessageImpl(
      fakeCtx(),
      {
        text: `Edge release ${release} shipped`,
        markdown: `Release: ${release}\nKV marker: ${key}`,
        channel: "#deploys",
      },
      { slack: { post } },
    );
    expect(digest.delivered).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(post.mock.calls[0]![0])).toContain(release);
  });
});
