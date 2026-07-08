// JSON-serializable DTOs for the cloudflare.* tasks. Never return raw
// Cloudflare API responses across a task boundary — map them in the port.

/** POST /zones/{zone}/purge_cache — zoneId defaults to CLOUDFLARE_ZONE_ID. */
export interface PurgeCacheInput {
  zoneId?: string;
  /** Purge everything in the zone. Ignored when `files` is set. */
  everything?: boolean;
  /** Specific URLs to purge. */
  files?: string[];
}

export interface PurgeCacheResult {
  zoneId: string;
  purged: boolean;
}

/** Upsert a DNS record (find by name+type, then create or update). */
export interface DnsUpsertInput {
  zoneId?: string;
  type: "A" | "AAAA" | "CNAME" | "TXT" | "MX";
  name: string;
  content: string;
  ttl?: number;
  proxied?: boolean;
}

export interface DnsUpsertResult {
  recordId: string;
  name: string;
}

/** PUT /accounts/{acct}/workers/scripts/{name} — accountId defaults to CLOUDFLARE_ACCOUNT_ID. */
export interface DeployWorkerInput {
  accountId?: string;
  scriptName: string;
  script: string;
}

export interface DeployWorkerResult {
  scriptName: string;
  deployed: boolean;
}
