// JSON-serializable DTOs for the browserbase.* task pack.
//
// Nothing here references @browserbasehq/sdk, playwright-core, `Buffer`,
// `Date`, or a stream. Every field is a plain JSON value so it can cross a
// workflow task boundary (ADR-0003). Byte/char limit fields stay required or
// optional exactly as the task contract needs them; the bounded-output shapes
// (`BoundedText`, `BoundedBinary`, `BoundedCollection`) come from the shared
// tasks-core contract (ADR-0020).

import type {
  BoundedBinary,
  BoundedCollection,
  BoundedText,
} from "@render-lab/tasks-core";

export type SessionStatus =
  | "PENDING"
  | "RUNNING"
  | "ERROR"
  | "TIMED_OUT"
  | "COMPLETED";
export type BrowserbaseRegion =
  | "us-west-2"
  | "us-east-1"
  | "eu-central-1"
  | "ap-southeast-1";

export interface ContextDTO {
  contextId: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
}
export interface CreateContextInput {
  projectId?: string;
}
export interface CreateContextResult {
  contextId: string;
}
export interface DeleteContextInput {
  contextId: string;
}
export interface DeleteContextResult {
  contextId: string;
  deleted: boolean;
}

export interface SessionDTO {
  sessionId: string;
  projectId: string;
  status: SessionStatus;
  contextId: string | null;
  region: BrowserbaseRegion;
  keepAlive: boolean;
  createdAt: string;
  updatedAt: string;
  startedAt: string;
  expiresAt: string;
}
export interface CreateSessionInput {
  idempotencyKey: string;
  projectId?: string;
  contextId?: string;
  persistContext?: boolean;
  region?: BrowserbaseRegion;
  keepAlive?: boolean;
  timeoutSeconds?: number;
  proxies?: boolean;
  blockAds?: boolean;
  solveCaptchas?: boolean;
  recordSession?: boolean;
  logSession?: boolean;
  viewport?: { width: number; height: number };
  allowedDomains?: string[];
  userMetadata?: Record<string, string>;
}
export interface CreateSessionResult extends SessionDTO {
  created: boolean;
}
export interface SessionIdInput {
  sessionId: string;
}
export interface CloseSessionResult {
  sessionId: string;
  status: SessionStatus;
  changed: boolean;
}

export type BrowserAction =
  | {
      type: "goto";
      url: string;
      waitUntil?: "load" | "domcontentloaded" | "networkidle";
    }
  | { type: "click"; selector: string }
  | { type: "fill"; selector: string; value: string }
  | { type: "press"; selector?: string; key: string }
  | { type: "select"; selector: string; value: string }
  | {
      type: "waitForSelector";
      selector: string;
      state?: "attached" | "detached" | "visible" | "hidden";
    }
  | { type: "extractText"; selector: string; maxBytes?: number };
export interface RunActionsInput extends SessionIdInput {
  actions: BrowserAction[];
  actionTimeoutMs?: number;
}
export interface ActionResultDTO {
  index: number;
  type: BrowserAction["type"];
  url: string;
  title: string;
  text: BoundedText | null;
}
export interface RunActionsResult {
  sessionId: string;
  actions: ActionResultDTO[];
}

export interface CaptureScreenshotInput extends SessionIdInput {
  fullPage?: boolean;
  format?: "png" | "jpeg";
  quality?: number;
  maxBytes?: number;
}
export interface CaptureScreenshotResult {
  sessionId: string;
  screenshot: BoundedBinary;
}
export interface UploadFileInput {
  name: string;
  contentType: string;
  base64: string;
}
export interface UploadFilesInput extends SessionIdInput {
  files: UploadFileInput[];
  maxTotalBytes?: number;
}
export interface UploadFilesResult {
  sessionId: string;
  files: Array<{ name: string; contentType: string; byteCount: number }>;
}

export interface DownloadDTO {
  downloadId: string;
  sessionId: string;
  filename: string;
  contentType: string;
  byteCount: number;
  checksum: string;
  createdAt: string;
}
export interface ListDownloadsInput extends SessionIdInput {
  filename?: string;
  contentType?: string;
  limit?: number;
  offset?: number;
}
export interface ListDownloadsResult {
  sessionId: string;
  downloads: DownloadDTO[];
  page: BoundedCollection;
}
export interface GetDownloadInput {
  downloadId: string;
  maxBytes?: number;
}
export interface GetDownloadResult extends DownloadDTO {
  content: BoundedBinary;
}

export interface GetSessionLogsInput extends SessionIdInput {
  limit?: number;
  maxBytes?: number;
}
export interface SessionLogDTO {
  method: string;
  pageId: number;
  timestamp: number | null;
  request: BoundedText;
  response: BoundedText;
}
export interface GetSessionLogsResult {
  sessionId: string;
  logs: SessionLogDTO[];
  page: BoundedCollection;
}
export interface GetSessionReplayInput extends SessionIdInput {
  limit?: number;
}
export interface ReplayPageDTO {
  pageId: string;
  startedAt: string | null;
  endedAt: string | null;
  playlistUrl: string;
}
export interface GetSessionReplayResult {
  sessionId: string;
  pages: ReplayPageDTO[];
  page: BoundedCollection;
}

/**
 * The raw session-log shape the port hands back before the task bounds it. The
 * SDK returns `params`/`result` as arbitrary objects; the port serializes those
 * to JSON strings inside `getSessionLogs` so no vendor object crosses the task
 * boundary. `getSessionLogs` (the task) then bounds `request`/`response` text.
 */
export interface RawSessionLog {
  method: string;
  pageId: number;
  timestamp: number | null;
  requestParams: unknown;
  requestBody: string;
  responseResult: unknown;
  responseBody: string;
}
