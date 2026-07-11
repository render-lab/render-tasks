/** DNS record types cloudflare.dnsUpsert accepts. */
export type DnsType = "A" | "AAAA" | "CNAME" | "TXT" | "MX";

/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface EdgeInput {
  /** Version/tag being released, e.g. "v1.4.2" (required). */
  release?: string;
  /** DNS record name to ensure points at the release, e.g. "app.acme.com". */
  hostname?: string;
  /** Target the DNS record should resolve to (required when `hostname` is set). */
  dnsContent?: string;
  /** DNS record type for the upsert. Defaults to "CNAME". */
  dnsType?: DnsType;
  /** Specific URLs to purge from the CDN cache. Empty/omitted => purge everything. */
  purgeUrls?: string[];
  /**
   * Deterministic ISO timestamp recorded in the KV deploy marker. Pass it so the
   * task stays deterministic across durable replays; defaults to now if omitted.
   */
  markedAt?: string;
  /** Informational channel label echoed in the Slack digest. */
  slackChannel?: string;
}

export interface EdgeConfig {
  release: string;
  hostname?: string;
  dnsContent?: string;
  dnsType: DnsType;
  purgeUrls: string[];
  markedAt: string;
  slackChannel: string;
}

function parseUrls(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed) || parsed.some((u) => typeof u !== "string")) {
    throw new Error("EDGE_PURGE_URLS must be a JSON array of URL strings.");
  }
  return parsed as string[];
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 * `release` is required — pass it per run, or set EDGE_RELEASE. When `hostname`
 * is set, `dnsContent` is required (there is nothing to point the record at).
 */
export function loadConfig(
  input: EdgeInput = {},
  env: NodeJS.ProcessEnv = process.env,
): EdgeConfig {
  const release = input.release ?? env.EDGE_RELEASE;
  if (!release) {
    throw new Error(
      "No release configured. Set EDGE_RELEASE or pass { release } to edge.deploy.",
    );
  }

  const hostname = input.hostname ?? env.EDGE_HOSTNAME;
  const dnsContent = input.dnsContent ?? env.EDGE_DNS_CONTENT;
  if (hostname && !dnsContent) {
    throw new Error(
      "A hostname was given but no dnsContent. Set EDGE_DNS_CONTENT or pass { dnsContent }.",
    );
  }

  return {
    release,
    hostname,
    dnsContent,
    dnsType: input.dnsType ?? (env.EDGE_DNS_TYPE as DnsType | undefined) ?? "CNAME",
    purgeUrls: input.purgeUrls ?? parseUrls(env.EDGE_PURGE_URLS) ?? [],
    markedAt: input.markedAt ?? new Date().toISOString(),
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#deploys",
  };
}

/**
 * The value written to Workers KV under `deploy:${release}`. A small
 * JSON-serialized marker — release + when it was marked — read back verbatim.
 */
export function deployMarker(release: string, markedAt: string): string {
  return JSON.stringify({ release, markedAt });
}
