// JSON-serializable DTOs for the e2b.* tasks (ADR-0003). No E2B SDK object —
// no `Sandbox`, `Execution`, `CommandResult`, `EntryInfo`, `Buffer`, `Date`, or
// stream — ever crosses a task boundary. client.ts maps every raw SDK value
// into one of these types, and bounded text/binary/collection outputs (ADR-0020)
// come from @render-lab/tasks-core so a result can never exceed its byte budget.

import type {
  BoundedBinary,
  BoundedCollection,
  BoundedText,
} from "@render-lab/tasks-core";

/** A sandbox is either live or snapshotted; `killed` is a terminal lifecycle result, not a state. */
export type SandboxStatus = "running" | "paused";

/** Languages the code-interpreter sandbox can execute in a single `runCode` call. */
export type CodeLanguage =
  | "python"
  | "javascript"
  | "typescript"
  | "r"
  | "java"
  | "bash";

/** Severity of a sandbox log line, normalized from the vendor's raw level. */
export type LogLevel = "debug" | "info" | "warn" | "error";

export interface SandboxDTO {
  sandboxId: string;
  templateId: string;
  status: SandboxStatus;
  startedAt: string;
  endAt: string;
  metadata: Record<string, string>;
}

export interface CreateSandboxInput {
  idempotencyKey: string;
  template?: string;
  timeoutMs?: number;
  metadata?: Record<string, string>;
  envs?: Record<string, string>;
  allowInternetAccess?: boolean;
}
export interface CreateSandboxResult extends SandboxDTO {
  created: boolean;
}
export interface SandboxIdInput {
  sandboxId: string;
}
export interface PauseSandboxInput extends SandboxIdInput {
  keepMemory?: boolean;
}
export interface SandboxLifecycleResult {
  sandboxId: string;
  status: SandboxStatus | "killed";
  changed: boolean;
}

export interface RunCommandInput extends SandboxIdInput {
  command: string;
  cwd?: string;
  envs?: Record<string, string>;
  timeoutMs?: number;
  maxOutputBytes?: number;
}
export interface RunCommandResult {
  sandboxId: string;
  exitCode: number;
  stdout: BoundedText;
  stderr: BoundedText;
}

export interface RunCodeInput extends SandboxIdInput {
  code: string;
  language?: CodeLanguage;
  envs?: Record<string, string>;
  timeoutMs?: number;
  maxOutputBytes?: number;
  maxResultBytes?: number;
  maxArtifactBytes?: number;
}
export interface CodeErrorDTO {
  name: string;
  value: string;
  traceback: BoundedText;
}
export interface CodeArtifactDTO {
  index: number;
  content: BoundedBinary;
}
export interface RunCodeResult {
  sandboxId: string;
  executionCount: number | null;
  textResults: BoundedText[];
  artifacts: CodeArtifactDTO[];
  stdout: BoundedText;
  stderr: BoundedText;
  error: CodeErrorDTO | null;
}

export interface WriteFileInput {
  path: string;
  encoding: "utf8" | "base64";
  content: string;
}
export interface WriteFilesInput extends SandboxIdInput {
  files: WriteFileInput[];
  maxTotalBytes?: number;
}
export interface WriteFilesResult {
  sandboxId: string;
  files: Array<{ path: string; byteCount: number }>;
}
export interface ReadFileInput extends SandboxIdInput {
  path: string;
  encoding?: "utf8" | "base64";
  maxBytes?: number;
}
export interface ReadFileResult {
  sandboxId: string;
  path: string;
  encoding: "utf8" | "base64";
  content: string;
  byteCount: number;
  returnedBytes: number;
  maxBytes: number;
  truncated: false;
}
export interface ListFilesInput extends SandboxIdInput {
  path: string;
  limit?: number;
}
export interface FileEntryDTO {
  name: string;
  path: string;
  type: "file" | "directory" | "symlink" | "other";
  size: number;
}
export interface ListFilesResult {
  sandboxId: string;
  entries: FileEntryDTO[];
  page: BoundedCollection;
}

export interface GetSandboxLogsInput extends SandboxIdInput {
  cursor?: number;
  direction?: "forward" | "backward";
  level?: LogLevel;
  search?: string;
  limit?: number;
  maxBytes?: number;
}
export interface SandboxLogDTO {
  timestamp: string;
  level: LogLevel;
  message: BoundedText;
  logger: string | null;
}
export interface GetSandboxLogsResult {
  sandboxId: string;
  logs: SandboxLogDTO[];
  cursor: number | null;
  page: BoundedCollection;
}
export interface GetSandboxMetricsInput extends SandboxIdInput {
  start?: string;
  end?: string;
  limit?: number;
}
export interface SandboxMetricDTO {
  timestamp: string;
  cpuUsedPct: number;
  cpuCount: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
}
export interface GetSandboxMetricsResult {
  sandboxId: string;
  metrics: SandboxMetricDTO[];
  page: BoundedCollection;
}

/**
 * Raw, still-unbounded shape the port returns from a code execution. The task
 * impl (runCode) wraps every field in a bounded output before it becomes a
 * `RunCodeResult`: `artifacts[].bytes` becomes a `BoundedBinary`, the text
 * streams become `BoundedText`. `bytes` is a `Uint8Array` and never leaves the
 * impl un-encoded — it does not cross a task boundary.
 */
export interface RawCodeExecution {
  executionCount: number | null;
  textResults: string[];
  artifacts: Array<{
    contentType: "image/png" | "image/jpeg";
    bytes: Uint8Array;
  }>;
  stdout: string;
  stderr: string;
  error: {
    name: string;
    value: string;
    traceback: string;
  } | null;
}
