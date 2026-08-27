import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudflareDeps } from "./client.js";
import { CLOUDFLARE_RETRY } from "./retry.js";
import type { DeleteDnsRecordInput, DeleteDnsRecordResult } from "./types.js";

/** Raw implementation of cloudflare.deleteDnsRecord. */
export async function deleteDnsRecordImpl(
  ctx: TaskContext,
  input: DeleteDnsRecordInput,
  deps: CloudflareDeps = defaultDeps,
): Promise<DeleteDnsRecordResult> {
  const { id } = await deps.cloudflare.deleteDnsRecord(input);
  return { id, deleted: true };
}

/** Delete a DNS record by id. */
export const deleteDnsRecord = task(
  { name: "cloudflare.deleteDnsRecord", retry: CLOUDFLARE_RETRY },
  deleteDnsRecordImpl,
);
