import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  DnsUpsertInput,
  DeployWorkerInput,
  PurgeCacheInput,
  ListDnsRecordsInput,
  DnsRecord,
  DeleteDnsRecordInput,
  WorkersKvPutInput,
  WorkersKvGetInput,
} from "./types.js";

export type { FetchLike };

/**
 * The slice of Cloudflare the tasks need. Impls depend on this port so they can
 * be unit-tested with a fake; the default implementation is `fetch`-backed. The
 * port resolves the zone/account defaults (from env) and returns which ids it
 * used, so the impls stay pure and hermetic.
 */
export interface CloudflarePort {
  purgeCache(input: PurgeCacheInput): Promise<{ zoneId: string }>;
  upsertDnsRecord(
    input: DnsUpsertInput,
  ): Promise<{ recordId: string; name: string }>;
  deployWorker(input: DeployWorkerInput): Promise<{ scriptName: string }>;
  listDnsRecords(input: ListDnsRecordsInput): Promise<DnsRecord[]>;
  deleteDnsRecord(input: DeleteDnsRecordInput): Promise<{ id: string }>;
  workersKvPut(input: WorkersKvPutInput): Promise<{ key: string }>;
  workersKvGet(
    input: WorkersKvGetInput,
  ): Promise<{ key: string; value: string | null }>;
}

export interface CloudflareDeps {
  cloudflare: CloudflarePort;
}

const BASE = "https://api.cloudflare.com/client/v4";

/**
 * Default Cloudflare port backed by the REST API.
 *
 * The API token / account / zone ids are read lazily on first call (never at
 * import) per ADR-0007. Cloudflare wraps responses as `{ success, result,
 * errors }`; a `success: false` (or non-2xx) throws a clear error so the durable
 * task retry fires (ADR-0005).
 */
export function cloudflareFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): CloudflarePort {
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.CLOUDFLARE_API_TOKEN;
    if (!t) {
      throw new Error(
        "CLOUDFLARE_API_TOKEN is required for the cloudflare.* tasks.",
      );
    }
    return t;
  };

  const zone = (given?: string): string => {
    const z = given ?? env.CLOUDFLARE_ZONE_ID;
    if (!z) {
      throw new Error(
        "A zoneId is required: pass { zoneId } or set CLOUDFLARE_ZONE_ID.",
      );
    }
    return z;
  };

  const account = (given?: string): string => {
    const a = given ?? env.CLOUDFLARE_ACCOUNT_ID;
    if (!a) {
      throw new Error(
        "An accountId is required: pass { accountId } or set CLOUDFLARE_ACCOUNT_ID.",
      );
    }
    return a;
  };

  const namespace = (given?: string): string => {
    const n = given ?? env.CLOUDFLARE_KV_NAMESPACE_ID;
    if (!n) {
      throw new Error(
        "A namespaceId is required: pass { namespaceId } or set CLOUDFLARE_KV_NAMESPACE_ID.",
      );
    }
    return n;
  };

  const { call } = createHttpClient({
    baseUrl: BASE,
    auth: () => ({ authorization: `Bearer ${token()}` }),
    label: "Cloudflare API",
    fetchImpl: opts.fetchImpl,
  });

  /**
   * Cloudflare returns 200 with `{ success: false, errors: [...] }` on logical
   * failures, so the non-2xx check in `call` is not enough. Preserve the
   * envelope check here: a `success: false` throws the same clear error so the
   * durable task retry fires.
   */
  const callCf = async (
    path: string,
    init?: {
      method?: string;
      body?: unknown;
      rawBody?: string;
      headers?: Record<string, string>;
    },
  ): Promise<any> => {
    const data = await call(path, init);
    if (data?.success === false) {
      const detail = Array.isArray(data?.errors)
        ? data.errors.map((e: any) => e?.message ?? "").join("; ")
        : "";
      throw new Error(`Cloudflare API ${path} failed: ${detail}`.trim());
    }
    return data;
  };

  return {
    async purgeCache(input) {
      const zoneId = zone(input.zoneId);
      const body = input.files?.length
        ? { files: input.files }
        : { purge_everything: input.everything ?? true };
      await callCf(`/zones/${zoneId}/purge_cache`, { method: "POST", body });
      return { zoneId };
    },

    async upsertDnsRecord(input) {
      const zoneId = zone(input.zoneId);
      const params = new URLSearchParams({
        type: input.type,
        name: input.name,
      });
      const existing = await callCf(`/zones/${zoneId}/dns_records?${params}`);
      const found = Array.isArray(existing?.result) ? existing.result[0] : undefined;
      const body = {
        type: input.type,
        name: input.name,
        content: input.content,
        ttl: input.ttl ?? 1,
        proxied: input.proxied ?? false,
      };
      const data = found
        ? await callCf(`/zones/${zoneId}/dns_records/${found.id}`, {
            method: "PUT",
            body,
          })
        : await callCf(`/zones/${zoneId}/dns_records`, {
            method: "POST",
            body,
          });
      return { recordId: data?.result?.id ?? "", name: data?.result?.name ?? input.name };
    },

    async deployWorker(input) {
      const accountId = account(input.accountId);
      await callCf(
        `/accounts/${accountId}/workers/scripts/${input.scriptName}`,
        { method: "PUT", body: { body_part: input.script } },
      );
      return { scriptName: input.scriptName };
    },

    async listDnsRecords(input) {
      const zoneId = zone(input.zoneId);
      const params = new URLSearchParams();
      if (input.type) params.set("type", input.type);
      if (input.name) params.set("name", input.name);
      const qs = params.toString();
      const data = await callCf(
        `/zones/${zoneId}/dns_records${qs ? `?${qs}` : ""}`,
      );
      const records = Array.isArray(data?.result) ? data.result : [];
      return records.map((r: any) => ({
        id: r?.id ?? "",
        type: r?.type ?? "",
        name: r?.name ?? "",
        content: r?.content ?? "",
        proxied: r?.proxied ?? false,
      }));
    },

    async deleteDnsRecord(input) {
      const zoneId = zone(input.zoneId);
      const data = await callCf(
        `/zones/${zoneId}/dns_records/${input.recordId}`,
        { method: "DELETE" },
      );
      return { id: data?.result?.id ?? input.recordId };
    },

    async workersKvPut(input) {
      const accountId = account(input.accountId);
      const namespaceId = namespace(input.namespaceId);
      const key = encodeURIComponent(input.key);
      await callCf(
        `/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/${key}`,
        {
          method: "PUT",
          rawBody: input.value,
          headers: { "content-type": "text/plain" },
        },
      );
      return { key: input.key };
    },

    async workersKvGet(input) {
      const accountId = account(input.accountId);
      const namespaceId = namespace(input.namespaceId);
      const key = encodeURIComponent(input.key);
      const path = `/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/${key}`;
      // KV GET returns the raw stored value (no `{ success, result }` envelope),
      // so use the plain `call` with a text response — no envelope success-check.
      // A missing key is a 404, which `call` surfaces as a throw; map that to
      // `null` rather than letting the durable retry fire on an absent key.
      try {
        const value = await call(path, { responseType: "text" });
        return { key: input.key, value: value ?? null };
      } catch (err) {
        if (err instanceof Error && / 404\b/.test(err.message)) {
          return { key: input.key, value: null };
        }
        throw err;
      }
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: CloudflareDeps = { cloudflare: cloudflareFetchPort() };
