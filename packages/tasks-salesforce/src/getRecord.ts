import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SalesforceDeps } from "./client.js";
import { SALESFORCE_READ_RETRY } from "./retry.js";
import type { GetRecordInput, SalesforceRecord } from "./types.js";

/**
 * Raw implementation of salesforce.getRecord. Thin typed delegation: fetch a
 * single sObject by ID with an optional field selection and return the flattened
 * JSON-only record DTO.
 */
export async function getRecordImpl(
  ctx: TaskContext,
  input: GetRecordInput,
  deps: SalesforceDeps = defaultDeps,
): Promise<SalesforceRecord> {
  return deps.salesforce.getRecord(input.object, input.recordId, input.fields);
}

/** Read one record by object + ID. */
export const getRecord = task(
  { name: "salesforce.getRecord", retry: SALESFORCE_READ_RETRY },
  getRecordImpl,
);
