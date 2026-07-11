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

/** GET /zones/{zone}/dns_records — filter by type and/or name. zoneId defaults to CLOUDFLARE_ZONE_ID. */
export interface ListDnsRecordsInput {
  zoneId?: string;
  /** Filter by record type (e.g. "A", "CNAME"). */
  type?: string;
  /** Filter by record name (exact). */
  name?: string;
}

/** A single DNS record, mapped to a plain DTO. */
export interface DnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied: boolean;
}

/** DELETE /zones/{zone}/dns_records/{recordId}. zoneId defaults to CLOUDFLARE_ZONE_ID. */
export interface DeleteDnsRecordInput {
  zoneId?: string;
  recordId: string;
}

export interface DeleteDnsRecordResult {
  id: string;
  deleted: boolean;
}

/**
 * PUT /accounts/{acct}/storage/kv/namespaces/{ns}/values/{key} — write a value.
 * accountId defaults to CLOUDFLARE_ACCOUNT_ID, namespaceId to CLOUDFLARE_KV_NAMESPACE_ID.
 */
export interface WorkersKvPutInput {
  accountId?: string;
  namespaceId?: string;
  key: string;
  value: string;
}

export interface WorkersKvPutResult {
  key: string;
  stored: boolean;
}

/**
 * GET /accounts/{acct}/storage/kv/namespaces/{ns}/values/{key} — read a value.
 * accountId defaults to CLOUDFLARE_ACCOUNT_ID, namespaceId to CLOUDFLARE_KV_NAMESPACE_ID.
 */
export interface WorkersKvGetInput {
  accountId?: string;
  namespaceId?: string;
  key: string;
}

export interface WorkersKvGetResult {
  key: string;
  /** The raw stored value, or `null` when the key does not exist. */
  value: string | null;
}
