import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  CreatePrivateServiceInput,
  DeployDTO,
  DeployStatus,
  KeyValueDTO,
  PostgresDTO,
  ProvisionKeyValueInput,
  ProvisionPostgresInput,
  ResourceStatus,
  ScaleServiceInput,
  ServiceDTO,
  TriggerDeployInput,
} from "./types.js";

export type { FetchLike };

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
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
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
  });

  /** GET the first `[{ <key>: {...} }]` list item matching an exact name. */
  const findByName = async (
    path: string,
    key: string,
    name: string,
  ): Promise<any | undefined> => {
    const list = await call(
      `${path}?name=${encodeURIComponent(name)}&limit=20`,
    );
    const items = Array.isArray(list) ? list : [];
    const match = items
      .map((entry: any) => entry?.[key] ?? entry)
      .find((r: any) => r?.name === name);
    return match;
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
      const existing = await findByName("/postgres", "postgres", input.name);
      if (existing) return toPostgresDTO(existing);
      const created = await call(`/postgres`, {
        method: "POST",
        body: {
          name: input.name,
          ownerId: owner(input.ownerId),
          plan: input.plan,
          region: input.region,
          version: input.version,
          databaseName: input.databaseName,
          databaseUser: input.databaseUser,
        },
      });
      return toPostgresDTO(created);
    },

    async ensureKeyValue(input) {
      const existing = await findByName("/key-value", "keyValue", input.name);
      if (existing) return toKeyValueDTO(existing);
      const created = await call(`/key-value`, {
        method: "POST",
        body: {
          name: input.name,
          ownerId: owner(input.ownerId),
          plan: input.plan,
          region: input.region,
          maxmemoryPolicy: input.maxmemoryPolicy,
        },
      });
      return toKeyValueDTO(created);
    },

    async ensurePrivateService(input) {
      const existing = await findByName("/services", "service", input.name);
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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: RenderDeps = { render: renderFetchPort() };
