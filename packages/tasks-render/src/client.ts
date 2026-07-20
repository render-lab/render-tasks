import { boundedText, createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import { RENDER_HTTP_BACKOFF } from "./retry.js";
import type {
  CreatePrivateServiceInput,
  CreateProjectInput,
  DeployDTO,
  DeployStatus,
  DiskDTO,
  KeyValueDTO,
  LogLineDTO,
  PostgresDTO,
  ProjectDTO,
  ProvisionKeyValueInput,
  ProvisionPostgresInput,
  ProvisionServiceInput,
  ResourceStatus,
  ScaleServiceInput,
  ServiceDTO,
  TriggerDeployInput,
} from "./types.js";

export type { FetchLike };

/** Default Postgres major version when a caller does not specify one. */
const DEFAULT_POSTGRES_VERSION = "18";

/**
 * The slice of the Render control-plane API the tasks need. Impls depend on this
 * port so they can be unit-tested with a fake; the default implementation is
 * `fetch`-backed. Every method returns a plain JSON DTO (ADR-0003) — never a raw
 * Render API object.
 *
 * `ensurePostgres` / `ensureKeyValue` / `ensurePrivateService` are **idempotent
 * by name**: they look the resource up first and create only when absent, so the
 * durable poll (which re-runs the whole task) never provisions a duplicate.
 */
export interface RenderPort {
  getService(serviceId: string): Promise<ServiceDTO>;
  triggerDeploy(input: TriggerDeployInput): Promise<DeployDTO>;
  getDeploy(serviceId: string, deployId: string): Promise<DeployDTO>;
  scaleService(
    input: ScaleServiceInput,
  ): Promise<{ numInstances: number | null; plan: string | null }>;
  setSuspended(serviceId: string, suspended: boolean): Promise<void>;
  /** Find-or-create a Postgres by name, returning its current status. */
  ensurePostgres(input: ProvisionPostgresInput): Promise<PostgresDTO>;
  /** Find-or-create a Key Value by name, returning its current status. */
  ensureKeyValue(input: ProvisionKeyValueInput): Promise<KeyValueDTO>;
  /**
   * Find-or-create a private service by name, returning it plus the id of the
   * deploy to await (the initial deploy on create, or the latest on find).
   */
  ensurePrivateService(
    input: CreatePrivateServiceInput,
  ): Promise<{ service: ServiceDTO; deployId: string | null }>;
  ensureService(
    input: ProvisionServiceInput,
  ): Promise<{ service: ServiceDTO; deployId: string | null; created: boolean }>;
  /**
   * Find-or-create a project by exact name (scoped to the owner), returning it
   * plus the id of its single environment. Idempotent so a retried deploy reuses
   * the same project rather than duplicating it.
   */
  ensureProject(
    input: CreateProjectInput,
  ): Promise<{ project: ProjectDTO; environmentId: string }>;
  deleteService(serviceId: string): Promise<{ alreadyMissing: boolean }>;
  deletePostgres(postgresId: string): Promise<{ alreadyMissing: boolean }>;
  deleteKeyValue(keyValueId: string): Promise<{ alreadyMissing: boolean }>;
  deleteDisk(diskId: string): Promise<{ alreadyMissing: boolean }>;
  deleteProject(projectId: string): Promise<{ alreadyMissing: boolean }>;
  listLogs(input: {
    resourceIds: string[];
    /** Workspace (owner) id — required by GET /v1/logs. */
    ownerId: string;
    /** Lower-bound timestamp (ISO 8601); scopes results by recency. */
    startTime?: string;
    maxBytes: number;
    maxLines: number;
  }): Promise<{ lines: LogLineDTO[]; truncated: boolean; nextStartTime: string | null }>;
}

export interface RenderDeps {
  render: RenderPort;
}

const BASE = "https://api.render.com/v1";

/** Map a raw Render service object to the plain DTO. */
function toServiceDTO(s: any): ServiceDTO {
  return {
    id: s?.id ?? "",
    name: s?.name ?? "",
    type: s?.type ?? "",
    runtime: s?.serviceDetails?.env ?? s?.runtime ?? null,
    region: s?.region ?? null,
    plan: s?.serviceDetails?.plan ?? s?.plan ?? null,
    repositoryUrl: s?.repo ?? s?.repositoryUrl ?? null,
    branch: s?.branch ?? null,
    createdAt: s?.createdAt ?? s?.created_at ?? "",
    updatedAt: s?.updatedAt ?? s?.updated_at ?? "",
    suspended: s?.suspended === "suspended",
    url: s?.serviceDetails?.url ?? s?.serviceDetails?.internalAddress ?? null,
    dashboardUrl: s?.dashboardUrl ?? null,
  };
}

/** Map a raw Render deploy object to the plain DTO. */
function toDeployDTO(serviceId: string, d: any): DeployDTO {
  return {
    id: d?.id ?? "",
    serviceId,
    status: (d?.status ?? "created") as DeployStatus,
    commitId: d?.commit?.id ?? null,
    createdAt: d?.createdAt ?? d?.created_at ?? "",
    updatedAt: d?.updatedAt ?? d?.updated_at ?? "",
    finishedAt: d?.finishedAt ?? d?.finished_at ?? null,
    failureReason: d?.failureReason ?? d?.failure_reason ?? null,
  };
}

function toPostgresDTO(p: any): PostgresDTO {
  return {
    id: p?.id ?? "",
    name: p?.name ?? "",
    status: (p?.status ?? "unknown") as ResourceStatus,
    plan: p?.plan ?? null,
    region: p?.region ?? null,
  };
}

function toKeyValueDTO(k: any): KeyValueDTO {
  return {
    id: k?.id ?? "",
    name: k?.name ?? "",
    status: (k?.status ?? "unknown") as ResourceStatus,
    plan: k?.plan ?? null,
    region: k?.region ?? null,
  };
}

function toProjectDTO(p: any): ProjectDTO {
  return {
    id: p?.id ?? "",
    name: p?.name ?? "",
  };
}

/**
 * Extract the id of a project's single environment. The Render API returns
 * environments as `environmentIds: string[]`; we also accept an `environments`
 * array of objects/strings defensively. Throws if none is present — a project
 * with no environment can't hold resources.
 */
function firstEnvironmentId(project: any): string {
  const envs = project?.environments;
  const id =
    project?.environmentIds?.[0] ??
    (typeof envs?.[0] === "string" ? envs[0] : envs?.[0]?.id);
  if (!id) {
    throw new Error(
      `Render project "${project?.name ?? project?.id ?? "?"}" has no environment to place resources in.`,
    );
  }
  return id;
}

function toDiskDTO(serviceId: string, d: any): DiskDTO {
  return {
    id: d?.id ?? "",
    ownerId: d?.ownerId ?? d?.owner_id ?? undefined,
    serviceId: d?.serviceId ?? d?.service_id ?? serviceId,
    name: d?.name ?? "",
    mountPath: d?.mountPath ?? d?.mount_path ?? "",
    sizeGB: d?.sizeGB ?? d?.size_gb ?? 0,
    createdAt: d?.createdAt ?? d?.created_at ?? "",
    updatedAt: d?.updatedAt ?? d?.updated_at ?? "",
  };
}

function cleanLogMessage(value: string): string {
  return value.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, "");
}

function toLogLine(raw: any): LogLineDTO {
  return {
    timestamp: raw?.timestamp ?? raw?.time ?? "",
    resourceId: raw?.resourceId ?? raw?.resource_id ?? "",
    level: raw?.level ?? "",
    type: raw?.type ?? "",
    message: cleanLogMessage(String(raw?.message ?? raw?.text ?? "")),
  };
}

/**
 * Default Render control-plane port backed by the REST API.
 *
 * `RENDER_API_KEY` is read lazily on first call (never at import) per ADR-0007;
 * `RENDER_OWNER_ID` supplies the default owner for the `provision*` /
 * `createPrivateService` creates and is overridable per input. A non-2xx throws
 * (via the shared client) so the durable task retry fires (ADR-0005).
 *
 * List endpoints return `[{ "<resource>": {...}, "cursor" }]`; create endpoints
 * return the object directly (services wrap it as `{ service, deployId }`).
 */
export function renderFetchPort(
  opts: {
    fetchImpl?: FetchLike;
    env?: NodeJS.ProcessEnv;
    /** Injectable sleep for the in-process 429/5xx backoff (tests). */
    sleep?: (ms: number) => Promise<void>;
    /** Injectable jitter source for the backoff (tests). */
    random?: () => number;
  } = {},
): RenderPort {
  const env = opts.env ?? process.env;

  const owner = (given?: string): string => {
    const o = given ?? env.RENDER_OWNER_ID;
    if (!o) {
      throw new Error(
        "An ownerId is required to provision resources: pass { ownerId } or set RENDER_OWNER_ID.",
      );
    }
    return o;
  };

  const apiKey = (): string => {
    const k = env.RENDER_API_KEY;
    if (!k) {
      throw new Error(
        "RENDER_API_KEY is required for the render.* control-plane tasks " +
          "(triggerDeploy, awaitDeploy, scaleService, suspend/resumeService, " +
          "provisionPostgres/KeyValue, createPrivateService, getService).",
      );
    }
    return k;
  };

  const { call } = createHttpClient({
    baseUrl: BASE,
    auth: () => ({ authorization: `Bearer ${apiKey()}` }),
    label: "Render API",
    fetchImpl: opts.fetchImpl,
    // Absorb a rate-limit burst in-process (see RENDER_HTTP_BACKOFF) so a poll's
    // re-dispatch doesn't sustain the workspace 429 limit.
    retry: { ...RENDER_HTTP_BACKOFF, sleep: opts.sleep, random: opts.random },
  });

  const callDelete = async (path: string): Promise<{ alreadyMissing: boolean }> => {
    try {
      await call(path, { method: "DELETE" });
      return { alreadyMissing: false };
    } catch (err: unknown) {
      if (String((err as Error).message).includes(" 404")) {
        return { alreadyMissing: true };
      }
      throw err;
    }
  };

  /** GET the first `[{ <key>: {...} }]` list item matching an exact name. */
  const findByName = async (
    path: string,
    key: string,
    name: string,
    ownerId?: string,
  ): Promise<any | undefined> => {
    const params = new URLSearchParams({ name, limit: "20" });
    if (ownerId) params.set("ownerId", ownerId);
    const list = await call(`${path}?${params.toString()}`);
    const items = Array.isArray(list) ? list : [];
    const match = items
      .map((entry: any) => entry?.[key] ?? entry)
      .find((r: any) => r?.name === name);
    return match;
  };

  const latestDeployId = async (serviceId: string): Promise<string | null> => {
    const latest = await call(`/services/${serviceId}/deploys?limit=1`);
    const deploy = Array.isArray(latest)
      ? (latest[0]?.deploy ?? latest[0])
      : undefined;
    return deploy?.id ?? null;
  };

  const serviceDetailsFor = (input: ProvisionServiceInput): Record<string, unknown> => {
    const serviceDetails: Record<string, unknown> = {};
    if ("runtime" in input && input.runtime) serviceDetails.env = input.runtime;
    if (input.plan) serviceDetails.plan = input.plan;
    if ("startCommand" in input && input.startCommand) {
      serviceDetails.startCommand = input.startCommand;
    }
    if (input.buildCommand) serviceDetails.buildCommand = input.buildCommand;
    if (input.preDeployCommand) serviceDetails.preDeployCommand = input.preDeployCommand;
    if (input.type === "web_service" && input.healthCheckPath) {
      serviceDetails.healthCheckPath = input.healthCheckPath;
    }
    if (input.type === "static_site") {
      serviceDetails.publishPath = input.publishPath;
    }
    if ("image" in input && input.image) {
      serviceDetails.env = "image";
      serviceDetails.image = { ownerId: owner(input.ownerId), imagePath: input.image };
    }
    // Docker (env: "docker") Git build: settings nest under
    // serviceDetails.envSpecificDetails (the API's dockerDetails shape), not the
    // flat buildCommand/startCommand path used for native runtimes. The `in`
    // check narrows away static_site (which has no runtime / docker fields).
    if ("runtime" in input && input.runtime === "docker") {
      const dockerDetails: Record<string, unknown> = {};
      if (input.dockerfilePath) dockerDetails.dockerfilePath = input.dockerfilePath;
      if (input.dockerContext) dockerDetails.dockerContext = input.dockerContext;
      if (input.dockerCommand) dockerDetails.dockerCommand = input.dockerCommand;
      if (Object.keys(dockerDetails).length > 0) {
        serviceDetails.envSpecificDetails = dockerDetails;
      }
    }
    if ("disk" in input && input.disk) {
      serviceDetails.disk = input.disk;
    }
    return serviceDetails;
  };

  const assertServiceCompatible = (existing: ServiceDTO, input: ProvisionServiceInput): void => {
    const problems: string[] = [];
    if (existing.type !== input.type) problems.push(`type is ${existing.type}`);
    if ("runtime" in input && input.runtime && existing.runtime && existing.runtime !== input.runtime) {
      problems.push(`runtime is ${existing.runtime}`);
    }
    if (problems.length > 0) {
      throw new Error(`Existing service ${input.name} is incompatible: ${problems.join(", ")}.`);
    }
  };

  return {
    async getService(serviceId) {
      return toServiceDTO(await call(`/services/${serviceId}`));
    },

    async triggerDeploy(input) {
      const body: Record<string, unknown> = {};
      if (input.clearCache) body.clearCache = "clear";
      if (input.commitId) body.commitId = input.commitId;
      const d = await call(`/services/${input.serviceId}/deploys`, {
        method: "POST",
        body,
      });
      return toDeployDTO(input.serviceId, d);
    },

    async getDeploy(serviceId, deployId) {
      const d = await call(`/services/${serviceId}/deploys/${deployId}`);
      return toDeployDTO(serviceId, d);
    },

    async scaleService(input) {
      let numInstances: number | null = null;
      let plan: string | null = null;
      if (input.numInstances !== undefined) {
        await call(`/services/${input.serviceId}/scale`, {
          method: "POST",
          body: { numInstances: input.numInstances },
        });
        numInstances = input.numInstances;
      }
      if (input.plan !== undefined) {
        await call(`/services/${input.serviceId}`, {
          method: "PATCH",
          body: { serviceDetails: { plan: input.plan } },
        });
        plan = input.plan;
      }
      return { numInstances, plan };
    },

    async setSuspended(serviceId, suspended) {
      await call(`/services/${serviceId}/${suspended ? "suspend" : "resume"}`, {
        method: "POST",
      });
    },

    async ensurePostgres(input) {
      const existing = await findByName("/postgres", "postgres", input.name, input.ownerId);
      if (existing) return toPostgresDTO(existing);
      const created = await call(`/postgres`, {
        method: "POST",
        body: {
          name: input.name,
          ownerId: owner(input.ownerId),
          plan: input.plan,
          region: input.region,
          // The Render API requires a version; default to a current major when
          // the caller does not specify one (else it 400s "version is required").
          version: input.version ?? DEFAULT_POSTGRES_VERSION,
          databaseName: input.databaseName,
          databaseUser: input.databaseUser,
          // Only placed in a project environment when the caller sets it;
          // JSON.stringify drops the key when undefined (like plan/region).
          environmentId: input.environmentId,
        },
      });
      return toPostgresDTO(created);
    },

    async ensureKeyValue(input) {
      const existing = await findByName("/key-value", "keyValue", input.name, input.ownerId);
      if (existing) return toKeyValueDTO(existing);
      const created = await call(`/key-value`, {
        method: "POST",
        body: {
          name: input.name,
          ownerId: owner(input.ownerId),
          plan: input.plan,
          region: input.region,
          maxmemoryPolicy: input.maxmemoryPolicy,
          environmentId: input.environmentId,
        },
      });
      return toKeyValueDTO(created);
    },

    async ensurePrivateService(input) {
      const existing = await findByName("/services", "service", input.name, input.ownerId);
      if (existing) {
        const latest = await call(
          `/services/${existing.id}/deploys?limit=1`,
        );
        const deploy = Array.isArray(latest)
          ? (latest[0]?.deploy ?? latest[0])
          : undefined;
        return {
          service: toServiceDTO(existing),
          deployId: deploy?.id ?? null,
        };
      }
      const serviceDetails: Record<string, unknown> = { plan: input.plan };
      if (input.image) {
        serviceDetails.env = "image";
        serviceDetails.image = { ownerId: owner(input.ownerId), imagePath: input.image };
      }
      const created = await call(`/services`, {
        method: "POST",
        body: {
          type: "private_service",
          name: input.name,
          ownerId: owner(input.ownerId),
          repo: input.repo,
          branch: input.branch,
          region: input.region,
          serviceDetails,
          envVars: input.envVars,
        },
      });
      const service = created?.service ?? created;
      return {
        service: toServiceDTO(service),
        deployId: created?.deployId ?? created?.deploy?.id ?? null,
      };
    },
    async ensureService(input) {
      const existing = await findByName("/services", "service", input.name, input.ownerId);
      if (existing) {
        const service = toServiceDTO(existing);
        assertServiceCompatible(service, input);
        return {
          service,
          deployId: await latestDeployId(service.id),
          created: false,
        };
      }
      const created = await call(`/services`, {
        method: "POST",
        body: {
          type: input.type,
          name: input.name,
          ownerId: owner(input.ownerId),
          repo: input.repo,
          branch: input.branch,
          rootDir: input.rootDir,
          region: input.region,
          // The Render API expects a "yes"/"no" string here, not a boolean;
          // sending a boolean fails the POST with 400 "invalid JSON".
          autoDeploy:
            input.autoDeploy === undefined ? undefined : input.autoDeploy ? "yes" : "no",
          serviceDetails: serviceDetailsFor(input),
          envVars: input.envVars,
          environmentId: input.environmentId,
        },
      });
      const service = toServiceDTO(created?.service ?? created);
      return {
        service,
        deployId: created?.deployId ?? created?.deploy?.id ?? null,
        created: true,
      };
    },
    async ensureProject(input) {
      const ownerId = owner(input.ownerId);
      const environmentName = input.environmentName ?? "production";
      const existing = await findByName("/projects", "project", input.name, ownerId);
      if (existing) {
        return { project: toProjectDTO(existing), environmentId: firstEnvironmentId(existing) };
      }
      // The POST creates the project AND its environment(s) atomically; the
      // response carries the new environment id (see firstEnvironmentId).
      const created = await call(`/projects`, {
        method: "POST",
        body: {
          name: input.name,
          ownerId,
          environments: [{ name: environmentName }],
        },
      });
      return { project: toProjectDTO(created), environmentId: firstEnvironmentId(created) };
    },
    async deleteService(serviceId) {
      return callDelete(`/services/${serviceId}`);
    },
    async deletePostgres(postgresId) {
      return callDelete(`/postgres/${postgresId}`);
    },
    async deleteKeyValue(keyValueId) {
      return callDelete(`/key-value/${keyValueId}`);
    },
    async deleteDisk(diskId) {
      return callDelete(`/disks/${diskId}`);
    },
    async deleteProject(projectId) {
      return callDelete(`/projects/${projectId}`);
    },
    async listLogs(input) {
      // GET /v1/logs requires ownerId + a repeated `resource` param (NOT
      // "resourceId"), and has no deploy filter — sending either 400s the query.
      const params = new URLSearchParams();
      params.set("ownerId", input.ownerId);
      for (const id of input.resourceIds) params.append("resource", id);
      if (input.startTime) params.set("startTime", input.startTime);
      params.set("limit", String(input.maxLines));
      const raw = await call(`/logs?${params.toString()}`);
      const entries = Array.isArray(raw) ? raw : (raw?.logs ?? raw?.results ?? []);
      const text = boundedText(
        entries.map((entry: any) => toLogLine(entry).message).join("\n"),
        input.maxBytes,
      );
      const lines = entries
        .slice(0, input.maxLines)
        .map(toLogLine);
      return {
        lines: text.truncated ? lines.slice(0, Math.max(1, lines.length - 1)) : lines,
        truncated: text.truncated || entries.length > input.maxLines,
        nextStartTime: raw?.nextStartTime ?? raw?.next_start_time ?? null,
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: RenderDeps = { render: renderFetchPort() };
