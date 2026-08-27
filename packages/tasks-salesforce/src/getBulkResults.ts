import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_READ_RETRY } from "./retry.js";
import type { BulkResults, GetBulkResultsInput } from "./types.js";

/**
 * Default page size for a Bulk results fetch. Kept below the 4 MB workflow
 * payload ceiling; page further with the returned `nextLocator`.
 */
const DEFAULT_MAX_RECORDS = 10_000;

/** Default byte ceiling for a returned CSV page, below the 4 MB payload limit. */
const DEFAULT_MAX_BYTES = 3_500_000;

/**
 * Raw implementation of salesforce.getBulkResults. Fetches one bounded CSV page
 * of results — query rows, or one of the ingest categories (successful, failed,
 * unprocessed). Applies the 10,000-record and 3,500,000-byte defaults so a
 * single page stays under the workflow payload ceiling; the port rejects a page
 * larger than `maxBytes` and asks the caller to lower `maxRecords`.
 */
export async function getBulkResultsImpl(
  ctx: TaskContext,
  input: GetBulkResultsInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<BulkResults> {
  return deps.salesforce.getBulkResults({
    ...input,
    maxRecords: input.maxRecords ?? DEFAULT_MAX_RECORDS,
    maxBytes: input.maxBytes ?? DEFAULT_MAX_BYTES,
  });
}

/** Fetch one bounded CSV page of Bulk results. */
export const getBulkResults = task(
  { name: "salesforce.getBulkResults", retry: SALESFORCE_READ_RETRY },
  getBulkResultsImpl,
);
