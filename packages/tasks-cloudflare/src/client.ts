import type {
  DnsUpsertInput,
  DeployWorkerInput,
  PurgeCacheInput,
} from "./types.js";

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
}

export interface CloudflareDeps {
  cloudflare: CloudflarePort;
}

/** Minimal fetch shape the Cloudflare port uses (JSON responses). */
export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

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
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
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

  const call = async (
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<any> => {
    const res = await doFetch(`${BASE}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        authorization: `Bearer ${token()}`,
        "content-type": "application/json",
      },
      ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.success === false) {
      const detail = Array.isArray(data?.errors)
        ? data.errors.map((e: any) => e?.message ?? "").join("; ")
        : await res.text().catch(() => "");
      throw new Error(
        `Cloudflare API ${path} failed: ${res.status} ${detail}`.trim(),
      );
    }
    return data;
  };

  return {
    async purgeCache(input) {
      const zoneId = zone(input.zoneId);
      const body = input.files?.length
        ? { files: input.files }
        : { purge_everything: input.everything ?? true };
      await call(`/zones/${zoneId}/purge_cache`, { method: "POST", body });
      return { zoneId };
    },

    async upsertDnsRecord(input) {
      const zoneId = zone(input.zoneId);
      const params = new URLSearchParams({
        type: input.type,
        name: input.name,
      });
      const existing = await call(`/zones/${zoneId}/dns_records?${params}`);
      const found = Array.isArray(existing?.result) ? existing.result[0] : undefined;
      const body = {
        type: input.type,
        name: input.name,
        content: input.content,
        ttl: input.ttl ?? 1,
        proxied: input.proxied ?? false,
      };
      const data = found
        ? await call(`/zones/${zoneId}/dns_records/${found.id}`, {
            method: "PUT",
            body,
          })
        : await call(`/zones/${zoneId}/dns_records`, {
            method: "POST",
            body,
          });
      return { recordId: data?.result?.id ?? "", name: data?.result?.name ?? input.name };
    },

    async deployWorker(input) {
      const accountId = account(input.accountId);
      await call(
        `/accounts/${accountId}/workers/scripts/${input.scriptName}`,
        { method: "PUT", body: { body_part: input.script } },
      );
      return { scriptName: input.scriptName };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: CloudflareDeps = { cloudflare: cloudflareFetchPort() };
