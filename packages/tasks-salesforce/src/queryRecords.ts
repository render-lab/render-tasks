import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_READ_RETRY } from "./retry.js";
import type { QueryRecordsInput, QueryRecordsResult } from "./types.js";

/**
 * Raw implementation of salesforce.queryRecords. Thin typed delegation: run a
 * SOQL query (first page) or follow the server-provided opaque `nextRecordsUrl`
 * (later pages), preserving that cursor for the caller to page through.
 */
export async function queryRecordsImpl(
  ctx: TaskContext,
  input: QueryRecordsInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<QueryRecordsResult> {
  return deps.salesforce.queryRecords(input);
}

/** Run SOQL or follow a pagination cursor. */
export const queryRecords = task(
  { name: "salesforce.queryRecords", retry: SALESFORCE_READ_RETRY },
  queryRecordsImpl,
);
