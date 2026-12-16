import { TaskRegistry } from "@renderinc/sdk/workflows";
import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getServiceImpl } from "../src/getService.js";
import { triggerDeployImpl } from "../src/triggerDeploy.js";
import { awaitInitialDeployIdImpl } from "../src/awaitInitialDeployId.js";
import { awaitDeployImpl } from "../src/awaitDeploy.js";
import { scaleServiceImpl } from "../src/scaleService.js";
import { suspendServiceImpl } from "../src/suspendService.js";
import { resumeServiceImpl } from "../src/resumeService.js";
import { provisionPostgresImpl } from "../src/provisionPostgres.js";
import { provisionKeyValueImpl } from "../src/provisionKeyValue.js";
import { createPrivateServiceImpl } from "../src/createPrivateService.js";
import { provisionServiceImpl } from "../src/provisionService.js";
import { ensureServiceImpl, type EnsureServiceResult } from "../src/ensureService.js";
import { createProjectImpl } from "../src/createProject.js";
import { deleteProjectImpl } from "../src/deleteProject.js";
import { deleteResourceImpl } from "../src/deleteResource.js";
import { getDeployDiagnosticsImpl } from "../src/getDeployDiagnostics.js";
import { classifyDeploy, classifyResource } from "../src/types.js";
import { renderFetchPort, type RenderDeps, type RenderPort, type FetchLike } from "../src/client.js";

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<RenderPort>): RenderDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    render: {
      getLatestDeployId: port.getLatestDeployId ?? (async () => null),
      getService: port.getService ?? (notCalled("getService") as any),
      triggerDeploy: port.triggerDeploy ?? (notCalled("triggerDeploy") as any),
      getDeploy: port.getDeploy ?? (notCalled("getDeploy") as any),
      scaleService: port.scaleService ?? (notCalled("scaleService") as any),
      setSuspended: port.setSuspended ?? (notCalled("setSuspended") as any),
      ensurePostgres: port.ensurePostgres ?? (notCalled("ensurePostgres") as any),
      ensureKeyValue: port.ensureKeyValue ?? (notCalled("ensureKeyValue") as any),
      ensurePrivateService:
        port.ensurePrivateService ?? (notCalled("ensurePrivateService") as any),
      ensureService: port.ensureService ?? (notCalled("ensureService") as any),
      ensureProject: port.ensureProject ?? (notCalled("ensureProject") as any),
      deleteService: port.deleteService ?? (notCalled("deleteService") as any),
      deletePostgres: port.deletePostgres ?? (notCalled("deletePostgres") as any),
      deleteKeyValue: port.deleteKeyValue ?? (notCalled("deleteKeyValue") as any),
      deleteDisk: port.deleteDisk ?? (notCalled("deleteDisk") as any),
      deleteProject: port.deleteProject ?? (notCalled("deleteProject") as any),
      listLogs: port.listLogs ?? (notCalled("listLogs") as any),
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
    const res = await getServiceImpl(fakeCtx(), { serviceId: "srv_1" }, fakeDeps({ getService }));
    expect(getService).toHaveBeenCalledWith("srv_1");
    expect(res).toEqual(svc);
  });
});

describe("triggerDeployImpl", () => {
  it("does not repeat a deploy on an ambiguous 503", async () => {
    const fetchImpl = vi.fn(async () => new Response("unavailable", { status: 503 }));
    const port = renderFetchPort({ env: { RENDER_API_KEY: "test" }, fetchImpl, sleep: async () => {} });
    await expect(port.triggerDeploy({ serviceId: "srv_1" })).rejects.toThrow(/503/);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("returns the created deploy id and status", async () => {
    const triggerDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_1",
      status: "build_in_progress" as const,
      commitId: "abc",
    }));
    const res = await triggerDeployImpl(
      fakeCtx(),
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
      fakeCtx(),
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
      awaitDeployImpl(fakeCtx(), { serviceId: "srv_1", deployId: "dep_1" }, fakeDeps({ getDeploy })),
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
      awaitDeployImpl(fakeCtx(), { serviceId: "srv_1", deployId: "dep_1" }, fakeDeps({ getDeploy })),
    ).rejects.toThrow(/failed/);
  });
});

describe("scaleServiceImpl", () => {
  it("passes numInstances and plan through and echoes the applied values", async () => {
    const scaleService = vi.fn(async () => ({ numInstances: 3, plan: "standard" }));
    const res = await scaleServiceImpl(
      fakeCtx(),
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
    await expect(scaleServiceImpl(fakeCtx(), { serviceId: "srv_1" }, fakeDeps({}))).rejects.toThrow(
      /at least one/,
    );
  });
});

describe("suspend / resume", () => {
  it("suspends", async () => {
    const setSuspended = vi.fn(async () => {});
    const res = await suspendServiceImpl(fakeCtx(), { serviceId: "srv_1" }, fakeDeps({ setSuspended }));
    expect(setSuspended).toHaveBeenCalledWith("srv_1", true);
    expect(res).toEqual({ serviceId: "srv_1", suspended: true });
  });
  it("resumes", async () => {
    const setSuspended = vi.fn(async () => {});
    const res = await resumeServiceImpl(fakeCtx(), { serviceId: "srv_1" }, fakeDeps({ setSuspended }));
    expect(setSuspended).toHaveBeenCalledWith("srv_1", false);
    expect(res).toEqual({ serviceId: "srv_1", suspended: false });
  });
});

describe("provisionPostgresImpl", () => {
  it("returns the DTO once available", async () => {
    const pg = { id: "pg_1", name: "db", status: "available" as const, plan: "basic", region: "oregon" };
    const ensurePostgres = vi.fn(async () => pg);
    const res = await provisionPostgresImpl(fakeCtx(), { name: "db" }, fakeDeps({ ensurePostgres }));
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
      provisionPostgresImpl(fakeCtx(), { name: "db" }, fakeDeps({ ensurePostgres })),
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
      provisionPostgresImpl(fakeCtx(), { name: "db" }, fakeDeps({ ensurePostgres })),
    ).rejects.toThrow(/provisioning failed/);
  });
});

describe("provisionKeyValueImpl", () => {
  it("returns the DTO once available", async () => {
    const kv = { id: "kv_1", name: "cache", status: "available" as const, plan: "starter", region: "oregon" };
    const ensureKeyValue = vi.fn(async () => kv);
    const res = await provisionKeyValueImpl(fakeCtx(), { name: "cache" }, fakeDeps({ ensureKeyValue }));
    expect(res).toEqual(kv);
  });
});

describe("createPrivateServiceImpl", () => {
  it("requires a source", async () => {
    await expect(
      createPrivateServiceImpl(fakeCtx(), { name: "worker" }, fakeDeps({})),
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
      fakeCtx(),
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
        fakeCtx(),
        { name: "worker", repo: "https://github.com/acme/worker" },
        fakeDeps({ ensurePrivateService }),
      ),
    ).rejects.toThrow(/still (deploying|in progress)/);
  });
});

// Shared fixtures for the provisionService branches below.
const webService = {
  id: "srv_web",
  name: "api",
  type: "web_service" as const,
  runtime: "node",
  suspended: false,
  url: "https://api.onrender.com",
  dashboardUrl: null,
};
const webInput = {
  type: "web_service" as const,
  name: "api",
  runtime: "node",
  repo: "https://github.com/acme/api",
  branch: "main",
  startCommand: "pnpm start",
};

/**
 * Provision deps: the Phase-1 find-or-create is injected as the `ensureService`
 * collaborator (in production the wrapped `render.ensureService` subtask), and
 * Phase 2 reads the deploy through the port's `getDeploy`. `render.ensureService`
 * on the port is left as its default thrower, so any *direct* re-list by the impl
 * fails the test — the whole point of the phase split.
 */
function provisionDeps(opts: {
  ensureService?: () => Promise<EnsureServiceResult>;
  getDeploy?: RenderPort["getDeploy"];
}) {
  return {
    ...fakeDeps({ getDeploy: opts.getDeploy }),
    ensureService:
      opts.ensureService ??
      (async () => {
        throw new Error("unexpected call to ensureService collaborator");
      }),
  };
}

describe("ensureServiceImpl (render.ensureService subtask)", () => {
  it("delegates the find-or-create to the port and returns {service, deployId, created}", async () => {
    const ensureService = vi.fn(async () => ({ service: webService, deployId: "dep_1", created: false }));
    const res = await ensureServiceImpl(fakeCtx(), webInput, fakeDeps({ ensureService }));
    expect(ensureService).toHaveBeenCalledWith(webInput);
    expect(res).toEqual({ service: webService, deployId: "dep_1", created: false });
  });
});

describe("provisionServiceImpl", () => {
  it("provisions a web service via the Phase-1 subtask and waits for the initial deploy", async () => {
    const ensureService = vi.fn(async () => ({ service: webService, deployId: "dep_1", created: true }));
    const getDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_web",
      status: "live" as const,
      commitId: "abc",
    }));

    const res = await provisionServiceImpl(fakeCtx(), webInput, provisionDeps({ ensureService, getDeploy }));

    // Phase 1 goes through the ensureService collaborator (the subtask), not a
    // direct port list.
    expect(ensureService).toHaveBeenCalledWith(webInput);
    // Phase 2 reads the deploy by id (service id + deploy id) — no /services list.
    expect(getDeploy).toHaveBeenCalledWith("srv_web", "dep_1");
    expect(res).toEqual({ service: webService, created: true, deployId: "dep_1", status: "live", live: true });
  });

  it("dispatches ensure once and gives the read-only child a fixed deploy ID", async () => {
    const run = vi.fn()
      .mockResolvedValueOnce({ service: webService, deployId: "dep_1", created: true })
      .mockResolvedValueOnce({ serviceId: webService.id, deployId: "dep_1", status: "live", live: true });
    const result = await provisionServiceImpl(fakeCtx({ run }), webInput);
    expect(run.mock.calls.map(([task]) => task.name)).toEqual(["render.ensureService", "render.awaitDeploy"]);
    expect(run.mock.calls[1][1]).toEqual({ serviceId: webService.id, deployId: "dep_1", returnOnFailure: true });
    expect(result.created).toBe(true);
  });

  it("dispatches a separate ID lookup before polling the exact deploy it returned", async () => {
    const run = vi.fn()
      .mockResolvedValueOnce({ service: webService, deployId: null, created: true })
      .mockResolvedValueOnce("dep_later")
      .mockResolvedValueOnce({ status: "live", live: true });
    const result = await provisionServiceImpl(fakeCtx({ run }), webInput);
    expect(run.mock.calls.map(([task, input]) => [task.name, input])).toEqual([
      ["render.ensureService", webInput],
      ["render.awaitInitialDeployId", { serviceId: webService.id }],
      ["render.awaitDeploy", { serviceId: webService.id, deployId: "dep_later", returnOnFailure: true }],
    ]);
    expect(result.deployId).toBe("dep_later");
  });

  it("makes one deploy-list request per lookup attempt, including after a transient error", async () => {
    const response = (body: unknown, status: number) => new Response(JSON.stringify(body), { status });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response([], 200))
      .mockResolvedValueOnce(response({ message: "unavailable" }, 503))
      .mockResolvedValueOnce(response([{ deploy: { id: "dep_later" } }], 200));
    const deps = { render: renderFetchPort({ fetchImpl, env: { RENDER_API_KEY: "test" } }) };
    const lookup = () => awaitInitialDeployIdImpl(fakeCtx(), { serviceId: webService.id }, deps);
    await expect(lookup()).rejects.toThrow("no deploy yet");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await expect(lookup()).rejects.toThrow("503");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(await lookup()).toBe("dep_later");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("waits for the initial deploy by service ID without provisioning twice", async () => {
    const ensureService = vi.fn(async () => ({ service: webService, deployId: null, created: true }));
    const getLatestDeployId = vi.fn(async () => "dep_later");
    const awaitDeploy = vi.fn(async () => ({
      serviceId: webService.id, deployId: "dep_later", status: "live" as const, live: true,
    }));
    const deps = { ...fakeDeps({}), ensureService, awaitDeploy };
    deps.render.getLatestDeployId = getLatestDeployId;
    const result = await provisionServiceImpl(fakeCtx(), webInput, deps);
    expect(ensureService).toHaveBeenCalledTimes(1);
    expect(getLatestDeployId).toHaveBeenCalledWith(webService.id);
    expect(awaitDeploy).toHaveBeenCalledWith({
      serviceId: webService.id, deployId: "dep_later", returnOnFailure: true,
    });
    expect(result.deployId).toBe("dep_later");
  });

  it("rejects an incompatible existing service surfaced by the subtask", async () => {
    const ensureService = vi.fn(async () => {
      throw new Error("Existing service api is incompatible: type is static_site.");
    });
    await expect(
      provisionServiceImpl(
        fakeCtx(),
        {
          type: "background_worker",
          name: "api",
          runtime: "node",
          repo: "https://github.com/acme/api",
          branch: "main",
          startCommand: "pnpm worker",
        },
        provisionDeps({ ensureService }),
      ),
    ).rejects.toThrow(/incompatible/);
  });

  it("returns live:false on a terminal deploy failure instead of throwing", async () => {
    const ensureService = vi.fn(async () => ({ service: webService, deployId: "dep_1", created: true }));
    const getDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_web",
      status: "build_failed" as const,
      commitId: null,
    }));

    const res = await provisionServiceImpl(fakeCtx(), webInput, provisionDeps({ ensureService, getDeploy }));

    // A doomed deploy is a RETURN (live:false) so repair-on-failure callers act
    // promptly, not a throw that re-polls for the full ~20-min window.
    expect(res).toEqual({
      service: webService,
      created: true,
      deployId: "dep_1",
      status: "build_failed",
      live: false,
    });
  });

  it("throws (re-poll) while the deploy is still in progress", async () => {
    const ensureService = vi.fn(async () => ({ service: webService, deployId: "dep_1", created: true }));
    const getDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_web",
      status: "build_in_progress" as const,
      commitId: null,
    }));
    await expect(
      provisionServiceImpl(fakeCtx(), webInput, provisionDeps({ ensureService, getDeploy })),
    ).rejects.toThrow(/still (deploying|in progress)/);
  });

  it("throws (re-poll) on the initial 'created' deploy status", async () => {
    const ensureService = vi.fn(async () => ({ service: webService, deployId: "dep_1", created: true }));
    const getDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_web",
      status: "created" as const,
      commitId: null,
    }));
    await expect(
      provisionServiceImpl(fakeCtx(), webInput, provisionDeps({ ensureService, getDeploy })),
    ).rejects.toThrow(/still (deploying|in progress)/);
  });

  it("throws (re-poll) when the service has no deploy yet", async () => {
    const ensureService = vi.fn(async () => ({ service: webService, deployId: null, created: true }));
    await expect(
      provisionServiceImpl(fakeCtx(), webInput, provisionDeps({ ensureService })),
    ).rejects.toThrow(/still (deploying|in progress)/);
  });

  it("re-throws a transient error from getDeploy so the durable retry fires", async () => {
    const ensureService = vi.fn(async () => ({ service: webService, deployId: "dep_1", created: true }));
    const getDeploy = vi.fn(async () => {
      throw new Error("Render API /services/srv_web/deploys/dep_1 failed: 429 rate limited");
    });
    await expect(
      provisionServiceImpl(fakeCtx(), webInput, provisionDeps({ ensureService, getDeploy })),
    ).rejects.toThrow(/429/);
  });
});

describe("deleteResourceImpl", () => {
  it("dispatches service deletion and preserves convergent missing state", async () => {
    const deleteService = vi.fn(async () => ({ alreadyMissing: true }));
    const res = await deleteResourceImpl(
      fakeCtx(),
      { kind: "service", id: "srv_1" },
      fakeDeps({ deleteService }),
    );
    expect(deleteService).toHaveBeenCalledWith("srv_1");
    expect(res).toEqual({ kind: "service", id: "srv_1", deleted: true, alreadyMissing: true });
  });

  it("dispatches datastore and disk deletions", async () => {
    const deletePostgres = vi.fn(async () => ({ alreadyMissing: false }));
    const deleteKeyValue = vi.fn(async () => ({ alreadyMissing: false }));
    const deleteDisk = vi.fn(async () => ({ alreadyMissing: false }));
    await deleteResourceImpl(fakeCtx(), { kind: "postgres", id: "pg_1" }, fakeDeps({ deletePostgres }));
    await deleteResourceImpl(fakeCtx(), { kind: "keyValue", id: "kv_1" }, fakeDeps({ deleteKeyValue }));
    await deleteResourceImpl(fakeCtx(), { kind: "disk", id: "disk_1" }, fakeDeps({ deleteDisk }));
    expect(deletePostgres).toHaveBeenCalledWith("pg_1");
    expect(deleteKeyValue).toHaveBeenCalledWith("kv_1");
    expect(deleteDisk).toHaveBeenCalledWith("disk_1");
  });
});

describe("createProjectImpl", () => {
  it("returns the project and its environment id from the port", async () => {
    const ensureProject = vi.fn(async () => ({
      project: { id: "prj_1", name: "acme-pr-42" },
      environmentId: "evm_1",
    }));
    const res = await createProjectImpl(
      fakeCtx(),
      { name: "acme-pr-42", ownerId: "tea-1" },
      fakeDeps({ ensureProject }),
    );
    expect(ensureProject).toHaveBeenCalledWith({ name: "acme-pr-42", ownerId: "tea-1" });
    expect(res).toEqual({ project: { id: "prj_1", name: "acme-pr-42" }, environmentId: "evm_1" });
  });
});

describe("deleteProjectImpl", () => {
  it("dispatches project deletion and preserves convergent missing state", async () => {
    const deleteProject = vi.fn(async () => ({ alreadyMissing: true }));
    const res = await deleteProjectImpl(fakeCtx(), { projectId: "prj_1" }, fakeDeps({ deleteProject }));
    expect(deleteProject).toHaveBeenCalledWith("prj_1");
    expect(res).toEqual({ projectId: "prj_1", deleted: true, alreadyMissing: true });
  });
});

describe("getDeployDiagnosticsImpl", () => {
  it("returns deploy status with bounded build and runtime logs", async () => {
    const getDeploy = vi.fn(async () => ({
      id: "dep_1",
      serviceId: "srv_1",
      status: "build_failed" as const,
      commitId: "abc",
      createdAt: "2026-07-01T00:00:00Z",
      updatedAt: "2026-07-01T00:01:00Z",
      finishedAt: "2026-07-01T00:02:00Z",
      failureReason: "Build command failed",
    }));
    const listLogs = vi.fn(async () => ({
      lines: [
        {
          timestamp: "2026-07-01T00:00:30Z",
          resourceId: "srv_1",
          level: "error",
          type: "build",
          message: "failed",
        },
      ],
      truncated: false,
      nextStartTime: null,
    }));

    const res = await getDeployDiagnosticsImpl(
      fakeCtx(),
      { serviceId: "srv_1", deployId: "dep_1", ownerId: "tea-owner", maxBytes: 10_000, maxLines: 50 },
      fakeDeps({ getDeploy, listLogs }),
    );

    // Forwards ownerId and scopes by the deploy's createdAt; no deployId (the
    // /logs endpoint has no deploy filter).
    expect(listLogs).toHaveBeenCalledWith({
      resourceIds: ["srv_1"],
      ownerId: "tea-owner",
      startTime: "2026-07-01T00:00:00Z",
      maxBytes: 10_000,
      maxLines: 50,
    });
    expect(res).toEqual({
      deploy: {
        id: "dep_1",
        serviceId: "srv_1",
        status: "build_failed",
        commitId: "abc",
        createdAt: "2026-07-01T00:00:00Z",
        updatedAt: "2026-07-01T00:01:00Z",
        finishedAt: "2026-07-01T00:02:00Z",
      },
      logs: [
        {
          timestamp: "2026-07-01T00:00:30Z",
          resourceId: "srv_1",
          level: "error",
          type: "build",
          message: "failed",
        },
      ],
      failureReason: "Build command failed",
      truncated: false,
      nextStartTime: null,
    });
  });
});

describe("renderFetchPort request bodies", () => {
  function capturingFetch(created: unknown): { fetchImpl: FetchLike; posts: Array<{ url: string; body: any }> } {
    const posts: Array<{ url: string; body: any }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      const isPost = (init?.method ?? "GET") === "POST";
      if (isPost) posts.push({ url, body: JSON.parse(init!.body as string) });
      // GET (findByName) returns an empty list so the create path runs.
      const raw = JSON.stringify(isPost ? created : []);
      return { ok: true, status: 200, text: async () => raw, json: async () => JSON.parse(raw) };
    };
    return { fetchImpl, posts };
  }

  it("defaults the Postgres version the Render API requires", async () => {
    const { fetchImpl, posts } = capturingFetch({
      id: "dpg",
      name: "db",
      status: "available",
      plan: null,
      region: null,
    });
    const port = renderFetchPort({
      env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" },
      fetchImpl,
    });

    await port.ensurePostgres({ name: "db" });

    expect(posts[0]!.url).toContain("/postgres");
    expect(posts[0]!.body.version).toBe("18");
  });

  it("maps a disabled autoDeploy setting to the off trigger", async () => {
    const { fetchImpl, posts } = capturingFetch({
      service: { id: "srv", name: "web", type: "web_service", suspended: false, url: null, dashboardUrl: null },
    });
    const port = renderFetchPort({
      env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" },
      fetchImpl,
    });

    await port.ensureService({
      type: "web_service",
      name: "web",
      runtime: "node",
      startCommand: "npm start",
      repo: "https://github.com/x/y",
      branch: "main",
      autoDeploy: false,
    });

    expect(posts[0]!.url).toContain("/services");
    expect(posts[0]!.body.autoDeployTrigger).toBe("off");
    expect(posts[0]!.body).not.toHaveProperty("autoDeploy");
  });

  const dockerServiceResponse = {
    service: { id: "srv", name: "web", type: "web_service", suspended: false, url: null, dashboardUrl: null },
  };

  it("listLogs builds a valid /logs query (resource + ownerId, no resourceId/deployId)", async () => {
    let calledUrl = "";
    const fetchImpl: FetchLike = async (url) => {
      calledUrl = url;
      return { ok: true, status: 200, text: async () => "[]", json: async () => [] };
    };
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k" }, fetchImpl });

    await port.listLogs({
      resourceIds: ["srv_1"],
      ownerId: "tea-1",
      startTime: "2026-07-01T00:00:00Z",
      maxBytes: 1000,
      maxLines: 50,
    });

    expect(calledUrl).toContain("/logs?");
    expect(calledUrl).toContain("resource=srv_1");
    expect(calledUrl).toContain("ownerId=tea-1");
    expect(calledUrl).toContain("startTime=");
    expect(calledUrl).toContain("limit=50");
    // The old invalid params must be gone (they 400 the endpoint).
    expect(calledUrl).not.toContain("resourceId");
    expect(calledUrl).not.toContain("deployId");
  });

  it("nests Docker build settings under serviceDetails.envSpecificDetails", async () => {
    const { fetchImpl, posts } = capturingFetch(dockerServiceResponse);
    const port = renderFetchPort({
      env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" },
      fetchImpl,
    });

    await port.ensureService({
      type: "web_service",
      name: "web",
      runtime: "docker",
      startCommand: "",
      repo: "https://github.com/x/y",
      branch: "main",
      dockerfilePath: "./apps/web/Dockerfile",
      dockerContext: ".",
      dockerCommand: "node server.js",
    });

    expect(posts[0]!.body.serviceDetails.env).toBe("docker");
    expect(posts[0]!.body.serviceDetails.envSpecificDetails).toEqual({
      dockerfilePath: "./apps/web/Dockerfile",
      dockerContext: ".",
      dockerCommand: "node server.js",
    });
    // Docker settings do not leak onto the flat native path.
    expect(posts[0]!.body.serviceDetails).not.toHaveProperty("dockerfilePath");
  });

  it("nests native commands and region in the service create request", async () => {
    const { fetchImpl, posts } = capturingFetch(dockerServiceResponse);
    const port = renderFetchPort({
      env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" },
      fetchImpl,
    });

    await port.ensureService({
      type: "web_service",
      name: "web",
      runtime: "node",
      region: "ohio",
      buildCommand: "npm ci",
      startCommand: "npm start",
      repo: "https://github.com/x/y",
      branch: "main",
    });

    expect(posts[0]!.body.serviceDetails).toEqual({
      env: "node",
      region: "ohio",
      envSpecificDetails: { buildCommand: "npm ci", startCommand: "npm start" },
    });
    expect(posts[0]!.body).not.toHaveProperty("region");
  });

  it("forwards dockerCommand only when set", async () => {
    const withCmd = capturingFetch(dockerServiceResponse);
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: withCmd.fetchImpl })
      .ensureService({
        type: "web_service",
        name: "web",
        runtime: "docker",
        startCommand: "",
        repo: "https://github.com/x/y",
        branch: "main",
        dockerfilePath: "./Dockerfile",
        dockerCommand: "./run",
      });
    expect(withCmd.posts[0]!.body.serviceDetails.envSpecificDetails.dockerCommand).toBe("./run");

    const noCmd = capturingFetch(dockerServiceResponse);
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: noCmd.fetchImpl })
      .ensureService({
        type: "web_service",
        name: "web",
        runtime: "docker",
        startCommand: "",
        repo: "https://github.com/x/y",
        branch: "main",
        dockerfilePath: "./Dockerfile",
      });
    expect(noCmd.posts[0]!.body.serviceDetails.envSpecificDetails).not.toHaveProperty("dockerCommand");
  });

  it("provisions an image-backed web service (env=image + image forwarded)", async () => {
    const { fetchImpl, posts } = capturingFetch(dockerServiceResponse);
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl });

    await port.ensureService({
      type: "web_service",
      name: "web",
      runtime: "image",
      startCommand: "",
      repo: "https://github.com/x/y",
      branch: "main",
      image: "mongo:8.0.20",
    });

    expect(posts[0]!.body.serviceDetails.env).toBe("image");
    // image must be a TOP-LEVEL field (sibling to serviceDetails), NOT nested in
    // serviceDetails — else Render 400s "image is required when using the image runtime".
    expect(posts[0]!.body.image).toEqual({ ownerId: "tea-1", imagePath: "mongo:8.0.20" });
    expect(posts[0]!.body.serviceDetails).not.toHaveProperty("image");
  });

  it("provisions an image-backed background worker (env=image + image forwarded)", async () => {
    const { fetchImpl, posts } = capturingFetch(dockerServiceResponse);
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl });

    await port.ensureService({
      type: "background_worker",
      name: "worker",
      runtime: "image",
      startCommand: "",
      repo: "https://github.com/x/y",
      branch: "main",
      image: "getmeili/meilisearch:v1.35.1",
    });

    expect(posts[0]!.body.serviceDetails.env).toBe("image");
    expect(posts[0]!.body.image).toEqual({ ownerId: "tea-1", imagePath: "getmeili/meilisearch:v1.35.1" });
    expect(posts[0]!.body.serviceDetails).not.toHaveProperty("image");
  });

  it("provisions an image-backed private service with a TOP-LEVEL image (mongodb case)", async () => {
    const { fetchImpl, posts } = capturingFetch({
      service: { id: "srv", name: "mongo", type: "private_service", suspended: false, url: null, dashboardUrl: null },
    });
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl });

    await port.ensureService({
      type: "private_service",
      name: "mongo",
      runtime: "image",
      startCommand: "",
      image: "mongo:8.0.20",
      plan: "starter",
    });

    // The regression that wedged LibreChat: image was nested in serviceDetails,
    // so Render 400'd "image is required". It must be top-level.
    expect(posts[0]!.body.image).toEqual({ ownerId: "tea-1", imagePath: "mongo:8.0.20" });
    expect(posts[0]!.body.serviceDetails.env).toBe("image");
    expect(posts[0]!.body.serviceDetails).not.toHaveProperty("image");
  });

  it("ensurePrivateService sends a TOP-LEVEL image too", async () => {
    const { fetchImpl, posts } = capturingFetch({
      service: { id: "srv", name: "cache", type: "private_service", suspended: false, url: null, dashboardUrl: null },
    });
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl });

    await port.ensurePrivateService({ name: "cache", image: "redis:7" });

    expect(posts[0]!.body.image).toEqual({ ownerId: "tea-1", imagePath: "redis:7" });
    expect(posts[0]!.body.serviceDetails.env).toBe("image");
    expect(posts[0]!.body.serviceDetails).not.toHaveProperty("image");
  });

  it("omits repo/branch for image services (mutually exclusive) and keeps them for git services", async () => {
    // Image service: even when the caller passes repo/branch (the factory always
    // does), they must be dropped — Render 400s "one of repo or image must be
    // specified" if both a repo and an image are sent.
    const img = capturingFetch({
      service: { id: "srv", name: "mongo", type: "private_service", suspended: false, url: null, dashboardUrl: null },
    });
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: img.fetchImpl })
      .ensureService({
        type: "private_service", name: "mongo", runtime: "image", startCommand: "",
        image: "mongo:8.0.20", repo: "https://github.com/x/y", branch: "main", plan: "starter",
      });
    expect(img.posts[0]!.body.image).toEqual({ ownerId: "tea-1", imagePath: "mongo:8.0.20" });
    expect(img.posts[0]!.body).not.toHaveProperty("repo");
    expect(img.posts[0]!.body).not.toHaveProperty("branch");

    // Git service: repo/branch present, no image object.
    const git = capturingFetch({
      service: { id: "srv", name: "web", type: "web_service", suspended: false, url: null, dashboardUrl: null },
    });
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: git.fetchImpl })
      .ensureService({
        type: "web_service", name: "web", runtime: "node", startCommand: "npm start",
        repo: "https://github.com/x/y", branch: "main",
      });
    expect(git.posts[0]!.body.repo).toBe("https://github.com/x/y");
    expect(git.posts[0]!.body.branch).toBe("main");
    expect(git.posts[0]!.body).not.toHaveProperty("image");
  });

  it("backs off and retries a 429 on the /services find-or-create, honoring Retry-After", async () => {
    // The rate-limit storm: the workspace bucket 429s the initial list. The
    // shared client absorbs it in-process (honoring Retry-After) rather than
    // letting a doomed request re-fire on the durable 15s re-dispatch.
    const statuses = [429, 200];
    let i = 0;
    const calls: string[] = [];
    const slept: number[] = [];
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url);
      const status = statuses[Math.min(i, statuses.length - 1)]!;
      i += 1;
      if (status === 429) {
        return {
          ok: false,
          status: 429,
          text: async () => '{"error":"rate limit exceeded"}',
          json: async () => ({ error: "rate limit exceeded" }),
          headers: { get: (n: string) => (n.toLowerCase() === "retry-after" ? "1" : null) },
        };
      }
      // GET /services?name=... -> empty list so the create path would run; but
      // this test only asserts the find (list) call retried past the 429.
      return { ok: true, status: 200, text: async () => "[]", json: async () => [] };
    };
    const port = renderFetchPort({
      env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" },
      fetchImpl,
      sleep: async (ms) => {
        slept.push(ms);
      },
      random: () => 1,
    });

    // ensureService starts by listing /services; the 429 must be retried, not thrown.
    await port.ensureService({
      type: "web_service",
      name: "web",
      runtime: "node",
      startCommand: "npm start",
      repo: "https://github.com/x/y",
      branch: "main",
    });

    // Two attempts at the list endpoint (429 then 200), one honored Retry-After sleep.
    const listCalls = calls.filter((u) => u.includes("/services?"));
    expect(listCalls.length).toBe(2);
    expect(slept).toEqual([1000]);
  });

  it("bounds a sustained 429 to a small number of in-process attempts, then throws", async () => {
    const calls: string[] = [];
    const slept: number[] = [];
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url);
      return {
        ok: false,
        status: 429,
        text: async () => "rate limit exceeded",
        json: async () => ({}),
        headers: { get: () => null },
      };
    };
    const port = renderFetchPort({
      env: { RENDER_API_KEY: "k" },
      fetchImpl,
      sleep: async (ms) => {
        slept.push(ms);
      },
      random: () => 1,
    });

    await expect(port.getService("srv_1")).rejects.toThrow(/429/);
    // Amplification is bounded: one call per attempt, capped — not an open loop.
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(calls.length).toBeLessThanOrEqual(5);
  });

  it("createProject reuses an existing project by name without a POST", async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      const method = init?.method ?? "GET";
      calls.push({ url, method });
      // GET /projects?name=... returns a matching project with one environment.
      const raw = JSON.stringify([
        { project: { id: "prj_1", name: "acme", environmentIds: ["evm_9"] }, cursor: "c" },
      ]);
      return { ok: true, status: 200, text: async () => raw, json: async () => JSON.parse(raw) };
    };
    const port = renderFetchPort({
      env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" },
      fetchImpl,
    });

    const res = await port.ensureProject({ name: "acme" });

    expect(res).toEqual({ project: { id: "prj_1", name: "acme" }, environmentId: "evm_9" });
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect(calls[0]!.url).toContain("/projects?");
    expect(calls[0]!.url).toContain("name=acme");
  });

  it("createProject POSTs environments:[{name}] and returns the new environment id", async () => {
    const posts: Array<{ url: string; body: any }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      if ((init?.method ?? "GET") === "POST") {
        posts.push({ url, body: JSON.parse(init!.body as string) });
        const raw = JSON.stringify({ id: "prj_new", name: "acme", environmentIds: ["evm_new"] });
        return { ok: true, status: 201, text: async () => raw, json: async () => JSON.parse(raw) };
      }
      // GET returns an empty list -> no match -> create path.
      return { ok: true, status: 200, text: async () => "[]", json: async () => [] };
    };
    const port = renderFetchPort({
      env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" },
      fetchImpl,
    });

    const res = await port.ensureProject({ name: "acme" });

    expect(posts[0]!.url).toContain("/projects");
    expect(posts[0]!.body).toEqual({
      name: "acme",
      ownerId: "tea-1",
      environments: [{ name: "production" }],
    });
    expect(res).toEqual({ project: { id: "prj_new", name: "acme" }, environmentId: "evm_new" });
  });

  it("deleteProject DELETEs the project path and treats 404 as alreadyMissing", async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET" });
      return { ok: false, status: 404, text: async () => "not found", json: async () => ({}) };
    };
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k" }, fetchImpl });

    const res = await port.deleteProject("prj_1");

    expect(calls[0]!.method).toBe("DELETE");
    expect(calls[0]!.url).toContain("/projects/prj_1");
    expect(res).toEqual({ alreadyMissing: true });
  });

  it("includes environmentId in provision create bodies when set", async () => {
    const pg = capturingFetch({ id: "dpg", name: "db", status: "available", plan: null, region: null });
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: pg.fetchImpl })
      .ensurePostgres({ name: "db", environmentId: "evm_1" });
    expect(pg.posts[0]!.body.environmentId).toBe("evm_1");

    const kv = capturingFetch({ id: "dkv", name: "cache", status: "available", plan: null, region: null });
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: kv.fetchImpl })
      .ensureKeyValue({ name: "cache", environmentId: "evm_1" });
    expect(kv.posts[0]!.body.environmentId).toBe("evm_1");

    const svc = capturingFetch({
      service: { id: "srv", name: "web", type: "web_service", suspended: false, url: null, dashboardUrl: null },
    });
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: svc.fetchImpl })
      .ensureService({
        type: "web_service",
        name: "web",
        runtime: "node",
        startCommand: "npm start",
        repo: "https://github.com/x/y",
        branch: "main",
        environmentId: "evm_1",
      });
    expect(svc.posts[0]!.body.environmentId).toBe("evm_1");
  });

  it("omits environmentId from provision create bodies when not set", async () => {
    const pg = capturingFetch({ id: "dpg", name: "db", status: "available", plan: null, region: null });
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: pg.fetchImpl })
      .ensurePostgres({ name: "db" });
    expect(pg.posts[0]!.body).not.toHaveProperty("environmentId");

    const kv = capturingFetch({ id: "dkv", name: "cache", status: "available", plan: null, region: null });
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: kv.fetchImpl })
      .ensureKeyValue({ name: "cache" });
    expect(kv.posts[0]!.body).not.toHaveProperty("environmentId");

    const svc = capturingFetch({
      service: { id: "srv", name: "web", type: "web_service", suspended: false, url: null, dashboardUrl: null },
    });
    await renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl: svc.fetchImpl })
      .ensureService({
        type: "web_service",
        name: "web",
        runtime: "node",
        startCommand: "npm start",
        repo: "https://github.com/x/y",
        branch: "main",
      });
    expect(svc.posts[0]!.body).not.toHaveProperty("environmentId");
  });
});

describe("renderFetchPort ensureService reconcile (find-or-UPDATE existing)", () => {
  // A fetch that FINDS an existing service (rather than the empty-list create
  // path) and records every write, so we can assert the reconcile PATCH + deploy.
  function reconcileFetch(existing: unknown): {
    fetchImpl: FetchLike;
    calls: Array<{ method: string; url: string; body: any }>;
  } {
    const calls: Array<{ method: string; url: string; body: any }> = [];
    const json = (v: unknown) => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(v),
      json: async () => v,
    });
    const fetchImpl: FetchLike = async (url, init) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      calls.push({ method, url, body });
      if (method === "GET" && url.includes("/services?")) return json([{ service: existing }]);
      if (method === "GET" && /\/deploys\?limit=1/.test(url)) return json([{ deploy: { id: "dep_latest" } }]);
      if (method === "POST" && url.endsWith("/deploys")) return json({ id: "dep_new", status: "created" });
      return json({});
    };
    return { fetchImpl, calls };
  }

  it.each(["npm start", "npm run next"])("preserves unmanaged native build settings for %s", async (startCommand) => {
    const { fetchImpl, calls } = reconcileFetch({
      id: "srv",
      name: "web",
      type: "web_service",
      serviceDetails: {
        env: "node", region: "ohio",
        envSpecificDetails: { buildCommand: "npm ci", startCommand: "npm start" },
      },
    });
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl });
    const result = await port.ensureService({
      type: "web_service", name: "web", runtime: "node", startCommand, repo: "https://github.com/x/y",
    });
    expect(result.service.region).toBe("ohio");
    const writes = calls.filter((c) => c.method !== "GET");
    if (startCommand === "npm start") {
      expect(writes).toEqual([]);
    } else {
      expect(writes.map((c) => c.method)).toEqual(["PATCH", "POST"]);
      expect(writes[0]!.body.serviceDetails.envSpecificDetails).toEqual({ startCommand });
    }
  });

  const dockerInput = {
    type: "web_service",
    name: "web",
    runtime: "docker",
    startCommand: "",
    repo: "https://github.com/x/y",
    branch: "main",
    dockerfilePath: "./Dockerfile",
    dockerCommand: "NEW",
  } as const;

  it("PATCHes the changed command, replaces env vars, and redeploys — returning the NEW deploy id", async () => {
    const stale = {
      id: "srv",
      name: "web",
      type: "web_service",
      serviceDetails: { env: "docker", envSpecificDetails: { dockerfilePath: "./Dockerfile", dockerCommand: "OLD" } },
    };
    const { fetchImpl, calls } = reconcileFetch(stale);
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl });

    const res = await port.ensureService({ ...dockerInput, envVars: [{ key: "A", value: "1" }] });

    const patch = calls.find((c) => c.method === "PATCH");
    expect(patch, "a stale existing service must be PATCHed with the repaired command").toBeDefined();
    expect(patch!.url).toContain("/services/srv");
    expect(patch!.body.serviceDetails.envSpecificDetails.dockerCommand).toBe("NEW");

    const put = calls.find((c) => c.method === "PUT");
    expect(put?.url).toContain("/services/srv/env-vars");

    // PATCH does not auto-deploy, so a fresh deploy must be triggered and returned.
    const deploy = calls.find((c) => c.method === "POST" && c.url.endsWith("/deploys"));
    expect(deploy, "the update must trigger a fresh deploy").toBeDefined();
    expect(res.created).toBe(false);
    expect(res.deployId).toBe("dep_new");
  });

  it("does not PATCH or redeploy an existing service that already matches", async () => {
    const matching = {
      id: "srv",
      name: "web",
      type: "web_service",
      serviceDetails: { env: "docker", envSpecificDetails: { dockerfilePath: "./Dockerfile", dockerCommand: "NEW" } },
    };
    const { fetchImpl, calls } = reconcileFetch(matching);
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl });

    const res = await port.ensureService(dockerInput);

    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/deploys"))).toBe(false);
    expect(res.created).toBe(false);
    expect(res.deployId).toBe("dep_latest");
  });

  // Regression: a Docker service stores its run command under
  // envSpecificDetails.dockerCommand and Render drops a flat serviceDetails.
  // startCommand entirely. Callers (the factory) still pass startCommand for a
  // docker service (dockerCommand copied into it). If serviceDetailsFor emits
  // that phantom startCommand, it can NEVER match the live service (which has
  // none) — so reconcile PATCHes + redeploys on every poll. This is the 50+
  // redeploy loop observed in production. An in-sync docker service must be a
  // no-op even when startCommand is passed.
  it("does not loop on a docker service that has no live startCommand (phantom-field safe)", async () => {
    const inSync = {
      id: "srv",
      name: "web",
      type: "web_service",
      serviceDetails: {
        env: "docker",
        plan: "starter",
        // Real Render docker services expose NO flat startCommand.
        envSpecificDetails: { dockerfilePath: "./Dockerfile", dockerContext: ".", dockerCommand: "/app/start.sh" },
      },
    };
    const { fetchImpl, calls } = reconcileFetch(inSync);
    const port = renderFetchPort({ env: { RENDER_API_KEY: "k", RENDER_OWNER_ID: "tea-1" }, fetchImpl });

    const res = await port.ensureService({
      type: "web_service",
      name: "web",
      runtime: "docker",
      // The factory copies dockerCommand into startCommand for docker services.
      startCommand: "/app/start.sh",
      repo: "https://github.com/x/y",
      branch: "main",
      plan: "starter",
      dockerfilePath: "./Dockerfile",
      dockerContext: ".",
      dockerCommand: "/app/start.sh",
    });

    expect(calls.some((c) => c.method === "PATCH"), "an in-sync docker service must not be PATCHed").toBe(false);
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/deploys")), "must not redeploy").toBe(false);
    expect(res.created).toBe(false);
    expect(res.deployId).toBe("dep_latest");
  });
});

it.each(["render.triggerDeploy"])(
  "disables automatic retries for %s",
  (name) => {
    expect(TaskRegistry.getInstance().get(name)?.options?.retry?.max_retries).toBe(0);
  },
);
