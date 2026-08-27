import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudflareDeps } from "./client.js";
import { CLOUDFLARE_RETRY } from "./retry.js";
import type { ListDnsRecordsInput, DnsRecord } from "./types.js";

/** Raw implementation of cloudflare.listDnsRecords. */
export async function listDnsRecordsImpl(
  ctx: TaskContext,
  input: ListDnsRecordsInput,
  deps: CloudflareDeps = defaultDeps,
): Promise<DnsRecord[]> {
  return deps.cloudflare.listDnsRecords(input);
}

/** List a zone's DNS records, optionally filtered by type/name. */
export const listDnsRecords = task(
  { name: "cloudflare.listDnsRecords", retry: CLOUDFLARE_RETRY },
  listDnsRecordsImpl,
);
