import { describe, expect, it, vi } from "vitest";
import { getServiceImpl } from "../src/getService.js";
import { triggerDeployImpl } from "../src/triggerDeploy.js";
import { awaitDeployImpl } from "../src/awaitDeploy.js";
import { scaleServiceImpl } from "../src/scaleService.js";
import { suspendServiceImpl } from "../src/suspendService.js";
import { resumeServiceImpl } from "../src/resumeService.js";
import { provisionPostgresImpl } from "../src/provisionPostgres.js";
import { provisionKeyValueImpl } from "../src/provisionKeyValue.js";
import { createPrivateServiceImpl } from "../src/createPrivateService.js";
import { classifyDeploy, classifyResource } from "../src/types.js";
import type { RenderDeps, RenderPort } from "../src/client.js";

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<RenderPort>): RenderDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    render: {
      getService: port.getService ?? (notCalled("getService") as any),
      triggerDeploy: port.triggerDeploy ?? (notCalled("triggerDeploy") as any),
      getDeploy: port.getDeploy ?? (notCalled("getDeploy") as any),
      scaleService: port.scaleService ?? (notCalled("scaleService") as any),
      setSuspended: port.setSuspended ?? (notCalled("setSuspended") as any),
      ensurePostgres: port.ensurePostgres ?? (notCalled("ensurePostgres") as any),
      ensureKeyValue: port.ensureKeyValue ?? (notCalled("ensureKeyValue") as any),
      ensurePrivateService:
        port.ensurePrivateService ?? (notCalled("ensurePrivateService") as any),
    },
  };
}

describe("classifyDeploy / classifyResource", () => {
  it("maps deploy statuses to gate states", () => {
    expect(classifyDeploy("live")).toBe("done");
    expect(classifyDeploy("build_in_progress")).toBe("wait");
    expect(classifyDeploy("update_failed")).toBe("fail");
    expect(classifyDeploy("canceled")).toBe("fail");
  });
  it("maps resource statuses to gate states", () => {
    expect(classifyResource("available")).toBe("done");
    expect(classifyResource("creating")).toBe("wait");
    expect(classifyResource("unavailable")).toBe("fail");
  });
});

describe("getServiceImpl", () => {
  it("delegates to the port", async () => {
    const svc = {
      id: "srv_1",
      name: "api",
      type: "web_service",
      suspended: false,
      url: null,
      dashboardUrl: null,
    };
    const getService = vi.fn(async () => svc);
    const res = await getServiceImpl({ serviceId: "srv_1" }, fakeDeps({ getService }));
    expect(getService).toHaveBeenCalledWith("srv_1");
    expect(res).toEqual(svc);
  });
});

describe("triggerDeployImpl", () => {
  it("returns the created deploy id and status", async () => {
    const triggerDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_1",
      status: "build_in_progress" as const,
      commitId: "abc",
    }));
    const res = await triggerDeployImpl(
      { serviceId: "srv_1", clearCache: true },
      fakeDeps({ triggerDeploy }),
    );
    expect(triggerDeploy).toHaveBeenCalledWith({ serviceId: "srv_1", clearCache: true });
    expect(res).toEqual({ serviceId: "srv_1", deployId: "dep_1", status: "build_in_progress" });
  });
});

describe("awaitDeployImpl", () => {
  it("returns live when the deploy is live", async () => {
    const getDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_1",
      status: "live" as const,
      commitId: null,
    }));
    const res = await awaitDeployImpl(
      { serviceId: "srv_1", deployId: "dep_1" },
      fakeDeps({ getDeploy }),
    );
    expect(res).toEqual({ serviceId: "srv_1", deployId: "dep_1", status: "live", live: true });
  });

  it("throws (re-poll) while the deploy is still building", async () => {
    const getDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_1",
      status: "build_in_progress" as const,
      commitId: null,
    }));
    await expect(
      awaitDeployImpl({ serviceId: "srv_1", deployId: "dep_1" }, fakeDeps({ getDeploy })),
    ).rejects.toThrow(/still in progress/);
  });

  it("throws a distinct failure when the deploy failed", async () => {
    const getDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_1",
      status: "build_failed" as const,
      commitId: null,
    }));
    await expect(
      awaitDeployImpl({ serviceId: "srv_1", deployId: "dep_1" }, fakeDeps({ getDeploy })),
    ).rejects.toThrow(/failed/);
  });
});

describe("scaleServiceImpl", () => {
  it("passes numInstances and plan through and echoes the applied values", async () => {
    const scaleService = vi.fn(async () => ({ numInstances: 3, plan: "standard" }));
    const res = await scaleServiceImpl(
      { serviceId: "srv_1", numInstances: 3, plan: "standard" },
      fakeDeps({ scaleService }),
    );
    expect(scaleService).toHaveBeenCalledWith({
      serviceId: "srv_1",
      numInstances: 3,
      plan: "standard",
    });
    expect(res).toEqual({ serviceId: "srv_1", numInstances: 3, plan: "standard" });
  });

  it("rejects when neither numInstances nor plan is given", async () => {
    await expect(scaleServiceImpl({ serviceId: "srv_1" }, fakeDeps({}))).rejects.toThrow(
      /at least one/,
    );
  });
});

describe("suspend / resume", () => {
  it("suspends", async () => {
    const setSuspended = vi.fn(async () => {});
    const res = await suspendServiceImpl({ serviceId: "srv_1" }, fakeDeps({ setSuspended }));
    expect(setSuspended).toHaveBeenCalledWith("srv_1", true);
    expect(res).toEqual({ serviceId: "srv_1", suspended: true });
  });
  it("resumes", async () => {
    const setSuspended = vi.fn(async () => {});
    const res = await resumeServiceImpl({ serviceId: "srv_1" }, fakeDeps({ setSuspended }));
    expect(setSuspended).toHaveBeenCalledWith("srv_1", false);
    expect(res).toEqual({ serviceId: "srv_1", suspended: false });
  });
});

describe("provisionPostgresImpl", () => {
  it("returns the DTO once available", async () => {
    const pg = { id: "pg_1", name: "db", status: "available" as const, plan: "basic", region: "oregon" };
    const ensurePostgres = vi.fn(async () => pg);
    const res = await provisionPostgresImpl({ name: "db" }, fakeDeps({ ensurePostgres }));
    expect(res).toEqual(pg);
  });

  it("throws (re-poll) while still creating — and does not create a duplicate", async () => {
    const ensurePostgres = vi.fn(async () => ({
      id: "pg_1",
      name: "db",
      status: "creating" as const,
      plan: null,
      region: null,
    }));
    await expect(
      provisionPostgresImpl({ name: "db" }, fakeDeps({ ensurePostgres })),
    ).rejects.toThrow(/still provisioning/);
    // idempotent find-or-create: only one ensure call per poll invocation.
    expect(ensurePostgres).toHaveBeenCalledTimes(1);
  });

  it("throws a distinct failure when unavailable", async () => {
    const ensurePostgres = vi.fn(async () => ({
      id: "pg_1",
      name: "db",
      status: "unavailable" as const,
      plan: null,
      region: null,
    }));
    await expect(
      provisionPostgresImpl({ name: "db" }, fakeDeps({ ensurePostgres })),
    ).rejects.toThrow(/provisioning failed/);
  });
});

describe("provisionKeyValueImpl", () => {
  it("returns the DTO once available", async () => {
    const kv = { id: "kv_1", name: "cache", status: "available" as const, plan: "starter", region: "oregon" };
    const ensureKeyValue = vi.fn(async () => kv);
    const res = await provisionKeyValueImpl({ name: "cache" }, fakeDeps({ ensureKeyValue }));
    expect(res).toEqual(kv);
  });
});

describe("createPrivateServiceImpl", () => {
  it("requires a source", async () => {
    await expect(
      createPrivateServiceImpl({ name: "worker" }, fakeDeps({})),
    ).rejects.toThrow(/requires a source/);
  });

  it("returns live once the initial deploy is live", async () => {
    const ensurePrivateService = vi.fn(async () => ({
      service: {
        id: "srv_9",
        name: "worker",
        type: "private_service",
        suspended: false,
        url: "http://worker:10000",
        dashboardUrl: null,
      },
      deployId: "dep_9",
    }));
    const getDeploy = vi.fn(async () => ({
      id: "dep_9",
      serviceId: "srv_9",
      status: "live" as const,
      commitId: null,
    }));
    const res = await createPrivateServiceImpl(
      { name: "worker", image: "ghcr.io/acme/worker:latest" },
      fakeDeps({ ensurePrivateService, getDeploy }),
    );
    expect(res).toEqual({
      serviceId: "srv_9",
      name: "worker",
      status: "live",
      live: true,
      url: "http://worker:10000",
    });
  });

  it("waits when the service exists but has no deploy yet", async () => {
    const ensurePrivateService = vi.fn(async () => ({
      service: {
        id: "srv_9",
        name: "worker",
        type: "private_service",
        suspended: false,
        url: null,
        dashboardUrl: null,
      },
      deployId: null,
    }));
    await expect(
      createPrivateServiceImpl(
        { name: "worker", repo: "https://github.com/acme/worker" },
        fakeDeps({ ensurePrivateService }),
      ),
    ).rejects.toThrow(/still deploying/);
  });
});
