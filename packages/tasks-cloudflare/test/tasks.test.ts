import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { purgeCacheImpl } from "../src/purgeCache.js";
import { dnsUpsertImpl } from "../src/dnsUpsert.js";
import { deployWorkerImpl } from "../src/deployWorker.js";
import { listDnsRecordsImpl } from "../src/listDnsRecords.js";
import { deleteDnsRecordImpl } from "../src/deleteDnsRecord.js";
import { workersKvPutImpl } from "../src/workersKvPut.js";
import { workersKvGetImpl } from "../src/workersKvGet.js";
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
      listDnsRecords: port.listDnsRecords ?? (notCalled("listDnsRecords") as any),
      deleteDnsRecord: port.deleteDnsRecord ?? (notCalled("deleteDnsRecord") as any),
      workersKvPut: port.workersKvPut ?? (notCalled("workersKvPut") as any),
      workersKvGet: port.workersKvGet ?? (notCalled("workersKvGet") as any),
    },
  };
}

describe("purgeCacheImpl", () => {
  it("delegates to the port and returns the resolved zoneId with purged=true", async () => {
    const purgeCache = vi.fn(async () => ({ zoneId: "zone_default" }));

    const res = await purgeCacheImpl(fakeCtx(), { everything: true }, fakeDeps({ purgeCache }));

    expect(purgeCache).toHaveBeenCalledWith({ everything: true });
    expect(res).toEqual({ zoneId: "zone_default", purged: true });
  });

  it("passes an explicit zoneId and file list through to the port", async () => {
    const purgeCache = vi.fn(async () => ({ zoneId: "zone_1" }));

    const res = await purgeCacheImpl(
      fakeCtx(),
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
      fakeCtx(),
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
      fakeCtx(),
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

describe("listDnsRecordsImpl", () => {
  it("delegates to the port and returns the record array", async () => {
    const records = [
      { id: "rec_1", type: "A", name: "acme.dev", content: "1.2.3.4", proxied: true },
    ];
    const listDnsRecords = vi.fn(async () => records);

    const res = await listDnsRecordsImpl(
      fakeCtx(),
      { type: "A", name: "acme.dev" },
      fakeDeps({ listDnsRecords }),
    );

    expect(listDnsRecords).toHaveBeenCalledWith({ type: "A", name: "acme.dev" });
    expect(res).toEqual(records);
  });
});

describe("deleteDnsRecordImpl", () => {
  it("delegates to the port and returns deleted=true", async () => {
    const deleteDnsRecord = vi.fn(async () => ({ id: "rec_1" }));

    const res = await deleteDnsRecordImpl(
      fakeCtx(),
      { recordId: "rec_1" },
      fakeDeps({ deleteDnsRecord }),
    );

    expect(deleteDnsRecord).toHaveBeenCalledWith({ recordId: "rec_1" });
    expect(res).toEqual({ id: "rec_1", deleted: true });
  });
});

describe("workersKvPutImpl", () => {
  it("delegates to the port and returns stored=true", async () => {
    const workersKvPut = vi.fn(async () => ({ key: "greeting" }));

    const res = await workersKvPutImpl(
      fakeCtx(),
      { key: "greeting", value: "hello" },
      fakeDeps({ workersKvPut }),
    );

    expect(workersKvPut).toHaveBeenCalledWith({ key: "greeting", value: "hello" });
    expect(res).toEqual({ key: "greeting", stored: true });
  });
});

describe("workersKvGetImpl", () => {
  it("delegates to the port and returns the stored value", async () => {
    const workersKvGet = vi.fn(async () => ({ key: "greeting", value: "hello" }));

    const res = await workersKvGetImpl(fakeCtx(), { key: "greeting" }, fakeDeps({ workersKvGet }));

    expect(workersKvGet).toHaveBeenCalledWith({ key: "greeting" });
    expect(res).toEqual({ key: "greeting", value: "hello" });
  });

  it("returns null for a missing key", async () => {
    const workersKvGet = vi.fn(async () => ({ key: "absent", value: null }));

    const res = await workersKvGetImpl(fakeCtx(), { key: "absent" }, fakeDeps({ workersKvGet }));

    expect(res).toEqual({ key: "absent", value: null });
  });
});
