export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export interface SalesforceRecord {
  id: string;
  object: string;
  fields: JsonObject;
}

export interface GetRecordInput {
  object: string;
  recordId: string;
  fields?: string[];
}
export interface QueryRecordsInput {
  soql?: string;
  nextRecordsUrl?: string;
}
export interface QueryRecordsResult {
  records: SalesforceRecord[];
  totalSize: number;
  done: boolean;
  nextRecordsUrl: string | null;
}
export interface CreateRecordInput {
  object: string;
  fields: JsonObject;
}
export interface RecordMutationResult {
  id: string;
  object: string;
  created: boolean;
}
export interface UpdateRecordInput {
  object: string;
  recordId: string;
  fields: JsonObject;
}
export interface UpdateRecordResult {
  id: string;
  object: string;
  updated: true;
}
export interface UpsertRecordInput {
  object: string;
  externalIdField: string;
  externalId: string;
  fields: JsonObject;
}
export interface DeleteRecordInput {
  object: string;
  recordId: string;
}
export interface DeleteRecordResult {
  id: string;
  object: string;
  deleted: true;
}

export type BulkJobKind = "ingest" | "query";
export type BulkIngestOperation = "insert" | "update" | "upsert" | "delete";
export type BulkJobState =
  | "Open"
  | "UploadComplete"
  | "InProgress"
  | "JobComplete"
  | "Aborted"
  | "Failed";

export interface SubmitBulkIngestInput {
  object: string;
  operation: BulkIngestOperation;
  csv: string;
  externalIdFieldName?: string;
  lineEnding?: "LF" | "CRLF";
  columnDelimiter?: "BACKQUOTE" | "CARET" | "COMMA" | "PIPE" | "SEMICOLON" | "TAB";
}
export interface SubmitBulkQueryInput {
  soql: string;
  operation?: "query" | "queryAll";
  columnDelimiter?: "BACKQUOTE" | "CARET" | "COMMA" | "PIPE" | "SEMICOLON" | "TAB";
  lineEnding?: "LF" | "CRLF";
}
export interface BulkJobRef {
  id: string;
  kind: BulkJobKind;
  state: BulkJobState;
}
export interface GetBulkJobInput {
  jobId: string;
  kind: BulkJobKind;
}
export interface BulkJob extends BulkJobRef {
  object: string | null;
  operation: string;
  createdAt: string | null;
  processedRecords: number;
  failedRecords: number;
  errorMessage: string | null;
}
export interface AwaitBulkJobInput extends GetBulkJobInput {}
export type BulkResultType = "query" | "successful" | "failed" | "unprocessed";
export interface GetBulkResultsInput {
  jobId: string;
  kind: BulkJobKind;
  resultType: BulkResultType;
  locator?: string;
  maxRecords?: number;
  maxBytes?: number;
}
export interface BulkResults {
  jobId: string;
  resultType: BulkResultType;
  csv: string;
  nextLocator: string | null;
  recordCount: number | null;
  byteCount: number;
}
export interface CancelBulkJobInput extends GetBulkJobInput {}
export interface CancelBulkJobResult extends BulkJobRef {}
