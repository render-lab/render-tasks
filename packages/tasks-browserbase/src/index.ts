// @render-lab/tasks-browserbase — durable Browserbase tasks.
//
// Importing this module registers the browserbase.* tasks (createContext,
// deleteContext, createSession, getSession, closeSession, runActions,
// captureScreenshot, uploadFiles, listDownloads, getDownload, getSessionLogs,
// getSessionReplay) with the Workflows TaskRegistry as a side effect. The pack
// reconnects to a session over its debug WebSocket URL for each short-lived
// Playwright operation and always tears the local connection down; only
// JSON-serializable DTOs cross a task boundary (ADR-0003). This wave ships no
// webhook adapter (Browserbase session state uses polling + explicit close).

export * from "./types.js";
export {
  IDEMPOTENCY_METADATA_KEY,
  browserbasePort,
  defaultDeps,
  type BrowserbasePort,
  type BrowserbaseDeps,
  type BrowserbasePortOptions,
  type BrowserbaseSDK,
  type FetchLike,
} from "./client.js";
export {
  BROWSERBASE_READ_RETRY,
  BROWSERBASE_CONVERGENT_RETRY,
  BROWSERBASE_NO_RETRY,
} from "./retry.js";

export { createContext, createContextImpl } from "./createContext.js";
export { deleteContext, deleteContextImpl } from "./deleteContext.js";
export { createSession, createSessionImpl } from "./createSession.js";
export { getSession, getSessionImpl } from "./getSession.js";
export { closeSession, closeSessionImpl } from "./closeSession.js";
export { runActions, runActionsImpl } from "./runActions.js";
export { captureScreenshot, captureScreenshotImpl } from "./captureScreenshot.js";
export { uploadFiles, uploadFilesImpl } from "./uploadFiles.js";
export { listDownloads, listDownloadsImpl } from "./listDownloads.js";
export { getDownload, getDownloadImpl } from "./getDownload.js";
export { getSessionLogs, getSessionLogsImpl } from "./getSessionLogs.js";
export { getSessionReplay, getSessionReplayImpl } from "./getSessionReplay.js";
