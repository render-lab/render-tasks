import { describe, expect, it, vi } from "vitest";
import { purgeCacheImpl } from "../src/purgeCache.js";
import { dnsUpsertImpl } from "../src/dnsUpsert.js";
import { deployWorkerImpl } from "../src/deployWorker.js";
import type { CloudflareDeps, CloudflarePort } from "../src/client.js";

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<CloudflarePort>): CloudflareDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    cloudflare: {
      purgeCache: port.purgeCache ?? (notCalled("purgeCache") as any),
      upsertDnsRecord: port.upsertDnsRecord ?? (notCalled("upsertDnsRecord") as any),
      deployWorker: port.deployWorker ?? (notCalled("deployWorker") as any),
    },
  };
}

describe("purgeCacheImpl", () => {
  it("delegates to the port and returns the resolved zoneId with purged=true", async () => {
    const purgeCache = vi.fn(async () => ({ zoneId: "zone_default" }));

    const res = await purgeCacheImpl({ everything: true }, fakeDeps({ purgeCache }));

    expect(purgeCache).toHaveBeenCalledWith({ everything: true });
    expect(res).toEqual({ zoneId: "zone_default", purged: true });
  });

  it("passes an explicit zoneId and file list through to the port", async () => {
    const purgeCache = vi.fn(async () => ({ zoneId: "zone_1" }));

    const res = await purgeCacheImpl(
      { zoneId: "zone_1", files: ["https://x/a", "https://x/b"] },
      fakeDeps({ purgeCache }),
    );

    expect(purgeCache).toHaveBeenCalledWith({
      zoneId: "zone_1",
      files: ["https://x/a", "https://x/b"],
    });
    expect(res).toEqual({ zoneId: "zone_1", purged: true });
  });
});

describe("dnsUpsertImpl", () => {
  it("delegates to the port and returns the record ref", async () => {
    const upsertDnsRecord = vi.fn(async () => ({ recordId: "rec_1", name: "api.acme.dev" }));

    const res = await dnsUpsertImpl(
      { type: "CNAME", name: "api.acme.dev", content: "acme.onrender.com" },
      fakeDeps({ upsertDnsRecord }),
    );

    expect(upsertDnsRecord).toHaveBeenCalledWith({
      type: "CNAME",
      name: "api.acme.dev",
      content: "acme.onrender.com",
    });
    expect(res).toEqual({ recordId: "rec_1", name: "api.acme.dev" });
  });
});

describe("deployWorkerImpl", () => {
  it("delegates to the port and returns deployed=true", async () => {
    const deployWorker = vi.fn(async () => ({ scriptName: "edge-fn" }));

    const res = await deployWorkerImpl(
      { scriptName: "edge-fn", script: "export default {}" },
      fakeDeps({ deployWorker }),
    );

    expect(deployWorker).toHaveBeenCalledWith({
      scriptName: "edge-fn",
      script: "export default {}",
    });
    expect(res).toEqual({ scriptName: "edge-fn", deployed: true });
  });
});
