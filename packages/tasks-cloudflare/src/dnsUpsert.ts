import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudflareDeps } from "./client.js";
import { CLOUDFLARE_RETRY } from "./retry.js";
import type { DnsUpsertInput, DnsUpsertResult } from "./types.js";

/** Raw implementation of cloudflare.dnsUpsert. */
export async function dnsUpsertImpl(
  ctx: TaskContext,
  input: DnsUpsertInput,
  deps: CloudflareDeps = defaultDeps,
): Promise<DnsUpsertResult> {
  return deps.cloudflare.upsertDnsRecord(input);
}

/** Create or update a DNS record (idempotent by name+type). */
export const dnsUpsert = task(
  { name: "cloudflare.dnsUpsert", retry: CLOUDFLARE_RETRY },
  dnsUpsertImpl,
);
