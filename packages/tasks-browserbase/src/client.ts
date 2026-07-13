import { inflateRawSync } from "node:zlib";
import Browserbase, { toFile } from "@browserbasehq/sdk";
import { chromium } from "playwright-core";
import { boundedText, type FetchLike } from "@render-lab/tasks-core";
import type {
  ActionResultDTO,
  BrowserbaseRegion,
  CaptureScreenshotInput,
  CreateSessionInput,
  DownloadDTO,
  ListDownloadsInput,
  RawSessionLog,
  ReplayPageDTO,
  RunActionsInput,
  SessionDTO,
  SessionStatus,
  UploadFilesInput,
} from "./types.js";

export type { FetchLike };

/**
 * The metadata key both packs reserve to make create tasks find-or-create. A
 * caller's `idempotencyKey` is stored under this key so a retried
 * `createSession` re-discovers the existing session instead of starting a
 * second paid one. Callers must not set it themselves — the port overwrites
 * any attempt.
 */
export const IDEMPOTENCY_METADATA_KEY = "_render_tasks_idempotency_key";

const DEFAULT_EXTRACT_MAX_BYTES = 262_144;

// --- Structural vendor seams --------------------------------------------------
//
// The port depends on these narrow structural shapes, never on the concrete
// @browserbasehq/sdk or playwright-core types. That keeps vendor types from
// leaking past the port (only DTOs cross a task boundary) and lets Tier 1 tests
// inject trivial fakes. The default factory casts the real SDK/browser to
// these shapes.

interface SdkSession {
  id: string;
  projectId: string;
  status: SessionStatus;
  contextId?: string | null;
  region: BrowserbaseRegion;
  keepAlive: boolean;
  createdAt: string | number | Date;
  updatedAt: string | number | Date;
  startedAt: string | number | Date;
  expiresAt: string | number | Date;
  userMetadata?: Record<string, unknown>;
}

interface SdkSessionLog {
  method: string;
  pageId: number;
  timestamp?: number | null;
  request?: { params?: unknown; rawBody?: string };
  response?: { result?: unknown; rawBody?: string };
}

interface SdkReplayPage {
  pageId: string;
  startTimeMs?: number | null;
  endTimeMs?: number | null;
  url: string;
}

interface SdkBinaryResponse {
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** The exact slice of the Browserbase SDK the port calls. */
export interface BrowserbaseSDK {
  contexts: {
    create(body: { projectId?: string }): Promise<{ id: string }>;
    delete(id: string): Promise<void>;
  };
  sessions: {
    create(body: Record<string, unknown>): Promise<SdkSession>;
    retrieve(id: string): Promise<SdkSession>;
    update(
      id: string,
      body: { status: "REQUEST_RELEASE"; projectId?: string },
    ): Promise<SdkSession>;
    list(query: { q?: string; status?: SessionStatus }): Promise<SdkSession[]>;
    debug(id: string): Promise<{ wsUrl: string }>;
    logs: { list(id: string): Promise<SdkSessionLog[]> };
    replays: { retrieve(id: string): Promise<{ pages: SdkReplayPage[] }> };
    downloads: { list(id: string): Promise<SdkBinaryResponse> };
    uploads: {
      create(id: string, body: { file: unknown }): Promise<{ message: string }>;
    };
  };
}

/** The Playwright surface the port drives over CDP. */
interface LocatorLike {
  click(): Promise<void>;
  fill(value: string): Promise<void>;
  press(key: string): Promise<void>;
  selectOption(value: string): Promise<void>;
  waitFor(options: {
    state?: "attached" | "detached" | "visible" | "hidden";
  }): Promise<void>;
  innerText(): Promise<string>;
}
interface KeyboardLike {
  press(key: string): Promise<void>;
}
interface PageLike {
  goto(
    url: string,
    options: { waitUntil?: "load" | "domcontentloaded" | "networkidle" },
  ): Promise<unknown>;
  locator(selector: string): LocatorLike;
  keyboard: KeyboardLike;
  screenshot(options: {
    fullPage?: boolean;
    type?: "png" | "jpeg";
    quality?: number;
  }): Promise<Uint8Array>;
  url(): string;
  title(): Promise<string>;
}
interface ContextLike {
  pages(): PageLike[];
}
interface BrowserLike {
  contexts(): ContextLike[];
  close(): Promise<void>;
}

export interface BrowserbasePort {
  createContext(projectId?: string): Promise<{ contextId: string }>;
  deleteContext(contextId: string): Promise<boolean>;
  findSession(idempotencyKey: string): Promise<SessionDTO | null>;
  createSession(input: CreateSessionInput): Promise<SessionDTO>;
  getSession(sessionId: string): Promise<SessionDTO>;
  closeSession(sessionId: string): Promise<SessionDTO>;
  runActions(input: RunActionsInput): Promise<ActionResultDTO[]>;
  captureScreenshot(input: CaptureScreenshotInput): Promise<Uint8Array>;
  uploadFiles(input: UploadFilesInput): Promise<void>;
  listDownloads(input: ListDownloadsInput): Promise<DownloadDTO[]>;
  getDownloadMetadata(downloadId: string): Promise<DownloadDTO>;
  getDownloadContent(downloadId: string): Promise<Uint8Array>;
  getSessionLogs(sessionId: string): Promise<RawSessionLog[]>;
  getSessionReplay(sessionId: string): Promise<ReplayPageDTO[]>;
}

export interface BrowserbaseDeps {
  browserbase: BrowserbasePort;
}

export interface BrowserbasePortOptions {
  apiKey?: string;
  projectId?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
  /**
   * SDK factory seam. The default constructs the real `Browserbase` client with
   * `maxRetries: 0`. Injected in Tier 1 tests with a structural fake. The port
   * always requests `maxRetries: 0` so vendor retries can never hide a durable
   * attempt.
   */
  createClient?: (options: {
    apiKey: string;
    maxRetries: number;
    fetch?: FetchLike;
  }) => BrowserbaseSDK;
  /** CDP connect seam. Defaults to `chromium.connectOverCDP`. */
  connectOverCDP?: (wsUrl: string) => Promise<BrowserLike>;
}

// --- Mapping helpers ----------------------------------------------------------

/** Normalize an SDK date field (string | number epoch | Date) to an ISO string. */
function toIso(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number") return new Date(value).toISOString();
  return value;
}

function toSessionDTO(s: SdkSession): SessionDTO {
  return {
    sessionId: s.id,
    projectId: s.projectId,
    status: s.status,
    contextId: s.contextId ?? null,
    region: s.region,
    keepAlive: s.keepAlive,
    createdAt: toIso(s.createdAt),
    updatedAt: toIso(s.updatedAt),
    startedAt: toIso(s.startedAt),
    expiresAt: toIso(s.expiresAt),
  };
}

/** Build the SDK create body, storing the idempotency key in reserved metadata. */
function toCreateBody(
  input: CreateSessionInput,
  projectId: string | undefined,
): Record<string, unknown> {
  const browserSettings: Record<string, unknown> = {};
  if (input.blockAds !== undefined) browserSettings.blockAds = input.blockAds;
  if (input.solveCaptchas !== undefined)
    browserSettings.solveCaptchas = input.solveCaptchas;
  if (input.recordSession !== undefined)
    browserSettings.recordSession = input.recordSession;
  if (input.logSession !== undefined)
    browserSettings.logSession = input.logSession;
  if (input.viewport !== undefined) browserSettings.viewport = input.viewport;
  if (input.allowedDomains !== undefined)
    browserSettings.allowedDomains = input.allowedDomains;
  if (input.contextId !== undefined) {
    browserSettings.context = {
      id: input.contextId,
      persist: input.persistContext ?? false,
    };
  }

  const body: Record<string, unknown> = {
    // Caller metadata first, then the reserved key overwrites any attempt to
    // set it — the reserved key is ours, never the caller's.
    userMetadata: {
      ...(input.userMetadata ?? {}),
      [IDEMPOTENCY_METADATA_KEY]: input.idempotencyKey,
    },
  };
  if (projectId !== undefined) body.projectId = projectId;
  if (input.region !== undefined) body.region = input.region;
  if (input.keepAlive !== undefined) body.keepAlive = input.keepAlive;
  if (input.timeoutSeconds !== undefined) body.timeout = input.timeoutSeconds;
  if (input.proxies !== undefined) body.proxies = input.proxies;
  if (Object.keys(browserSettings).length > 0)
    body.browserSettings = browserSettings;
  return body;
}

// --- Minimal ZIP reader for Browserbase session downloads --------------------
//
// The SDK returns all session downloads as a single zip archive with no
// per-file metadata endpoint. We read the central directory to enumerate
// entries (name, size, CRC-32 as checksum) and extract one entry on demand.
// Only node:zlib is used — no external dependency. A download id encodes the
// session id and entry name so the id-only `getDownload*` port methods can map
// back to the archive.

interface ZipEntry {
  name: string;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function findEndOfCentralDirectory(buf: Buffer): number {
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new Error("Invalid download archive: end-of-central-directory missing");
}

function parseZipEntries(buf: Buffer): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(buf);
  const total = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("Invalid download archive: central-directory header");
    }
    const method = buf.readUInt16LE(offset + 10);
    const crc32 = buf.readUInt32LE(offset + 16);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString("utf8", offset + 46, offset + 46 + nameLength);
    entries.push({
      name,
      method,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function extractZipEntry(buf: Buffer, entry: ZipEntry): Uint8Array {
  const h = entry.localHeaderOffset;
  if (buf.readUInt32LE(h) !== 0x04034b50) {
    throw new Error("Invalid download archive: local file header");
  }
  const nameLength = buf.readUInt16LE(h + 26);
  const extraLength = buf.readUInt16LE(h + 28);
  const start = h + 30 + nameLength + extraLength;
  const raw = buf.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return new Uint8Array(raw);
  if (entry.method === 8) return new Uint8Array(inflateRawSync(raw));
  throw new Error(`Unsupported download compression method ${entry.method}`);
}

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  html: "text/html",
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  zip: "application/zip",
};

function guessContentType(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return CONTENT_TYPE_BY_EXTENSION[ext] ?? "application/octet-stream";
}

function toDownloadDTO(sessionId: string, entry: ZipEntry): DownloadDTO {
  return {
    downloadId: encodeDownloadId(sessionId, entry.name),
    sessionId,
    filename: entry.name,
    contentType: guessContentType(entry.name),
    byteCount: entry.uncompressedSize,
    checksum: (entry.crc32 >>> 0).toString(16).padStart(8, "0"),
    // The zip's DOS timestamp is not a reliable ISO source; downloads carry no
    // server creation time in this archive, so this is left empty by design.
    createdAt: "",
  };
}

function encodeDownloadId(sessionId: string, name: string): string {
  return Buffer.from(JSON.stringify({ sessionId, name }), "utf8").toString(
    "base64url",
  );
}

function decodeDownloadId(downloadId: string): {
  sessionId: string;
  name: string;
} {
  try {
    const parsed = JSON.parse(
      Buffer.from(downloadId, "base64url").toString("utf8"),
    ) as { sessionId?: unknown; name?: unknown };
    if (typeof parsed.sessionId === "string" && typeof parsed.name === "string") {
      return { sessionId: parsed.sessionId, name: parsed.name };
    }
  } catch {
    // fall through to the shared error below
  }
  throw new Error(`Invalid downloadId: ${downloadId}`);
}

// --- Default port -------------------------------------------------------------

function defaultCreateClient(options: {
  apiKey: string;
  maxRetries: number;
  fetch?: FetchLike;
}): BrowserbaseSDK {
  return new Browserbase({
    apiKey: options.apiKey,
    maxRetries: options.maxRetries,
    ...(options.fetch ? { fetch: options.fetch as never } : {}),
  }) as unknown as BrowserbaseSDK;
}

async function defaultConnectOverCDP(wsUrl: string): Promise<BrowserLike> {
  return (await chromium.connectOverCDP(wsUrl)) as unknown as BrowserLike;
}

/**
 * Default Browserbase port. The SDK client is built lazily on the first port
 * call (never at import) with the credential read at that moment (ADR-0007) and
 * `maxRetries: 0` (ADR-0005). Browser operations reconnect to the session's
 * debug WebSocket URL, run one bounded operation, and always close the local
 * CDP connection in `finally` — closing the local connection never releases a
 * `keepAlive` session; `closeSession` explicitly sends `REQUEST_RELEASE`.
 */
export function browserbasePort(
  options: BrowserbasePortOptions = {},
): BrowserbasePort {
  const env = options.env ?? process.env;
  const createClient = options.createClient ?? defaultCreateClient;
  const connect = options.connectOverCDP ?? defaultConnectOverCDP;

  const apiKey = (): string => {
    const key = options.apiKey ?? env.BROWSERBASE_API_KEY;
    if (!key) {
      throw new Error(
        "BROWSERBASE_API_KEY is required for the browserbase.* tasks.",
      );
    }
    return key;
  };

  const resolveProjectId = (explicit?: string): string | undefined =>
    explicit ?? options.projectId ?? env.BROWSERBASE_PROJECT_ID;

  let client: BrowserbaseSDK | null = null;
  const sdk = (): BrowserbaseSDK => {
    if (!client) {
      client = createClient({
        apiKey: apiKey(),
        maxRetries: 0,
        fetch: options.fetchImpl,
      });
    }
    return client;
  };

  // Reconnect to the session over CDP, run one operation against the first
  // page, and always tear down the local connection.
  async function withPage<T>(
    sessionId: string,
    fn: (page: PageLike) => Promise<T>,
  ): Promise<T> {
    const { wsUrl } = await sdk().sessions.debug(sessionId);
    const browser = await connect(wsUrl);
    try {
      const context = browser.contexts()[0];
      if (!context) throw new Error("No browser context on the session");
      const page = context.pages()[0];
      if (!page) throw new Error("No page on the session");
      return await fn(page);
    } finally {
      await browser.close();
    }
  }

  async function downloadsArchive(sessionId: string): Promise<Buffer> {
    const response = await sdk().sessions.downloads.list(sessionId);
    return Buffer.from(await response.arrayBuffer());
  }

  return {
    async createContext(projectId) {
      const body = resolveProjectId(projectId);
      const created = await sdk().contexts.create(
        body ? { projectId: body } : {},
      );
      return { contextId: created.id };
    },

    async deleteContext(contextId) {
      try {
        await sdk().contexts.delete(contextId);
        return true;
      } catch (error) {
        // A repeated delete (or one for an expired context) 404s; normalize
        // that to "already gone" instead of a durable-retry loop.
        if ((error as { status?: number })?.status === 404) return false;
        throw error;
      }
    },

    async findSession(idempotencyKey) {
      const q = `user_metadata['${IDEMPOTENCY_METADATA_KEY}']:'${idempotencyKey}'`;
      const sessions = await sdk().sessions.list({ q });
      const match = sessions[0];
      return match ? toSessionDTO(match) : null;
    },

    async createSession(input) {
      const session = await sdk().sessions.create(
        toCreateBody(input, resolveProjectId(input.projectId)),
      );
      return toSessionDTO(session);
    },

    async getSession(sessionId) {
      return toSessionDTO(await sdk().sessions.retrieve(sessionId));
    },

    async closeSession(sessionId) {
      const projectId = resolveProjectId();
      const session = await sdk().sessions.update(sessionId, {
        status: "REQUEST_RELEASE",
        ...(projectId ? { projectId } : {}),
      });
      return toSessionDTO(session);
    },

    async runActions(input) {
      return withPage(input.sessionId, async (page) => {
        const results: ActionResultDTO[] = [];
        for (const [index, action] of input.actions.entries()) {
          let text: ActionResultDTO["text"] = null;
          switch (action.type) {
            case "goto":
              await page.goto(action.url, {
                waitUntil: action.waitUntil ?? "load",
              });
              break;
            case "click":
              await page.locator(action.selector).click();
              break;
            case "fill":
              await page.locator(action.selector).fill(action.value);
              break;
            case "press":
              if (action.selector)
                await page.locator(action.selector).press(action.key);
              else await page.keyboard.press(action.key);
              break;
            case "select":
              await page.locator(action.selector).selectOption(action.value);
              break;
            case "waitForSelector":
              await page
                .locator(action.selector)
                .waitFor({ state: action.state });
              break;
            case "extractText":
              text = boundedText(
                (await page.locator(action.selector).innerText()) ?? "",
                action.maxBytes ?? DEFAULT_EXTRACT_MAX_BYTES,
              );
              break;
            default: {
              const exhaustive: never = action;
              throw new Error(
                `Unsupported browser action: ${String(exhaustive)}`,
              );
            }
          }
          results.push({
            index,
            type: action.type,
            url: page.url(),
            title: await page.title(),
            text,
          });
        }
        return results;
      });
    },

    async captureScreenshot(input) {
      return withPage(input.sessionId, (page) =>
        page.screenshot({
          fullPage: input.fullPage ?? false,
          type: input.format ?? "png",
          ...(input.format === "jpeg" && input.quality !== undefined
            ? { quality: input.quality }
            : {}),
        }),
      );
    },

    async uploadFiles(input) {
      for (const file of input.files) {
        const bytes = Buffer.from(file.base64, "base64");
        const uploadable = await toFile(bytes, file.name, {
          type: file.contentType,
        });
        await sdk().sessions.uploads.create(input.sessionId, {
          file: uploadable,
        });
      }
    },

    async listDownloads(input) {
      const archive = await downloadsArchive(input.sessionId);
      return parseZipEntries(archive).map((entry) =>
        toDownloadDTO(input.sessionId, entry),
      );
    },

    async getDownloadMetadata(downloadId) {
      const { sessionId, name } = decodeDownloadId(downloadId);
      const archive = await downloadsArchive(sessionId);
      const entry = parseZipEntries(archive).find((e) => e.name === name);
      if (!entry) throw new Error(`Download not found: ${name}`);
      return toDownloadDTO(sessionId, entry);
    },

    async getDownloadContent(downloadId) {
      const { sessionId, name } = decodeDownloadId(downloadId);
      const archive = await downloadsArchive(sessionId);
      const entry = parseZipEntries(archive).find((e) => e.name === name);
      if (!entry) throw new Error(`Download not found: ${name}`);
      return extractZipEntry(archive, entry);
    },

    async getSessionLogs(sessionId) {
      const logs = await sdk().sessions.logs.list(sessionId);
      return logs.map((log) => ({
        method: log.method,
        pageId: log.pageId,
        timestamp: log.timestamp ?? null,
        requestParams: log.request?.params ?? null,
        requestBody: log.request?.rawBody ?? "",
        responseResult: log.response?.result ?? null,
        responseBody: log.response?.rawBody ?? "",
      }));
    },

    async getSessionReplay(sessionId) {
      const { pages } = await sdk().sessions.replays.retrieve(sessionId);
      return pages.map((p) => ({
        pageId: p.pageId,
        startedAt: p.startTimeMs != null ? new Date(p.startTimeMs).toISOString() : null,
        endedAt: p.endTimeMs != null ? new Date(p.endTimeMs).toISOString() : null,
        playlistUrl: p.url,
      }));
    },
  };
}

// Import-time construction is forbidden (ADR-0007): the default deps hold a
// port whose SDK client is built lazily on first use, so importing this module
// never reads a credential or opens a connection.
export const defaultDeps: BrowserbaseDeps = { browserbase: browserbasePort() };
