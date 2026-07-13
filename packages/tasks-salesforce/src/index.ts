// @render-lab/tasks-salesforce — durable Salesforce REST + Bulk API 2.0 tasks.
//
// Importing this module registers the salesforce.* tasks (getRecord,
// queryRecords, createRecord, updateRecord, upsertRecord, deleteRecord,
// submitBulkIngest, submitBulkQuery, getBulkJob, awaitBulkJob, getBulkResults,
// cancelBulkJob) with the Workflows TaskRegistry as a side effect. Salesforce
// Change Data Capture / Platform Events use streaming APIs and are out of scope,
// so this pack exposes no webhook subpath (ADR-0017).

export * from "./types.js";
export {
  salesforceFetchPort,
  defaultDeps,
  type SalesforcePort,
  type SalesforceDeps,
  type SalesforceFetchLike,
  type SalesforceHttpPortOptions,
} from "./client.js";
export {
  SALESFORCE_READ_RETRY,
  SALESFORCE_SAFE_WRITE_RETRY,
  SALESFORCE_NO_RETRY,
  SALESFORCE_AWAIT_RETRY,
} from "./retry.js";
export { getRecord, getRecordImpl } from "./getRecord.js";
export { queryRecords, queryRecordsImpl } from "./queryRecords.js";
export { createRecord, createRecordImpl } from "./createRecord.js";
export { updateRecord, updateRecordImpl } from "./updateRecord.js";
export { upsertRecord, upsertRecordImpl } from "./upsertRecord.js";
export { deleteRecord, deleteRecordImpl } from "./deleteRecord.js";
export { submitBulkIngest, submitBulkIngestImpl } from "./submitBulkIngest.js";
export { submitBulkQuery, submitBulkQueryImpl } from "./submitBulkQuery.js";
export { getBulkJob, getBulkJobImpl } from "./getBulkJob.js";
export { awaitBulkJob, awaitBulkJobImpl } from "./awaitBulkJob.js";
export { getBulkResults, getBulkResultsImpl } from "./getBulkResults.js";
export { cancelBulkJob, cancelBulkJobImpl } from "./cancelBulkJob.js";
