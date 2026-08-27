import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createContextImpl } from "../src/createContext.js";
import { deleteContextImpl } from "../src/deleteContext.js";
import { createSessionImpl } from "../src/createSession.js";
import { getSessionImpl } from "../src/getSession.js";
import { closeSessionImpl } from "../src/closeSession.js";
import { runActionsImpl } from "../src/runActions.js";
import { captureScreenshotImpl } from "../src/captureScreenshot.js";
import { uploadFilesImpl } from "../src/uploadFiles.js";
import { listDownloadsImpl } from "../src/listDownloads.js";
import { getDownloadImpl } from "../src/getDownload.js";
import { getSessionLogsImpl } from "../src/getSessionLogs.js";
import { getSessionReplayImpl } from "../src/getSessionReplay.js";
import {
  BROWSERBASE_NO_RETRY,
  BROWSERBASE_READ_RETRY,
} from "../src/retry.js";
import type { BrowserbaseDeps, BrowserbasePort } from "../src/client.js";
import type {
  DownloadDTO,
  RawSessionLog,
  ReplayPageDTO,
  SessionDTO,
} from "../src/types.js";

// --- Fixtures -----------------------------------------------------------------

function session(overrides: Partial<SessionDTO> = {}): SessionDTO {
  return {
    sessionId: "sess_1",
    projectId: "proj_1",
    status: "RUNNING",
    contextId: null,
    region: "us-west-2",
    keepAlive: true,
    createdAt: "2026-07-13T00:00:00.000Z",
    updatedAt: "2026-07-13T00:00:00.000Z",
    startedAt: "2026-07-13T00:00:00.000Z",
    expiresAt: "2026-07-13T01:00:00.000Z",
    ...overrides,
  };
}

function download(overrides: Partial<DownloadDTO> = {}): DownloadDTO {
  return {
    downloadId: "dl_1",
    sessionId: "sess_1",
    filename: "report.pdf",
    contentType: "application/pdf",
    byteCount: 3,
    checksum: "00000000",
    createdAt: "",
    ...overrides,
  };
}

/** Full BrowserbasePort with vi.fn stubs; override only what a test needs. */
function fakeDeps(overrides: Partial<BrowserbasePort> = {}): BrowserbaseDeps {
  const port: BrowserbasePort = {
    createContext: vi.fn(async () => ({ contextId: "ctx_1" })),
    deleteContext: vi.fn(async () => true),
    findSession: vi.fn(async () => null),
    createSession: vi.fn(async () => session()),
    getSession: vi.fn(async () => session()),
    closeSession: vi.fn(async () => session({ status: "COMPLETED" })),
    runActions: vi.fn(async () => []),
    captureScreenshot: vi.fn(async () => new Uint8Array([1, 2, 3])),
    uploadFiles: vi.fn(async () => undefined),
    listDownloads: vi.fn(async () => []),
    getDownloadMetadata: vi.fn(async () => download()),
    getDownloadContent: vi.fn(async () => new Uint8Array([1, 2, 3])),
    getSessionLogs: vi.fn(async () => []),
    getSessionReplay: vi.fn(async () => []),
    ...overrides,
  };
  return { browserbase: port };
}

// --- Context and session lifecycle -------------------------------------------

describe("context lifecycle", () => {
  it("createContext uses zero retries and returns only contextId", async () => {
    expect(BROWSERBASE_NO_RETRY.maxRetries).toBe(0);
    const result = await createContextImpl(
      fakeCtx(),
      { projectId: "proj_1" },
      fakeDeps({ createContext: vi.fn(async () => ({ contextId: "ctx_9" })) }),
    );
    expect(result).toEqual({ contextId: "ctx_9" });
  });

  it("deleteContext reports deleted:false on a repeated (404) delete", async () => {
    const gone = await deleteContextImpl(
      fakeCtx(),
      { contextId: "ctx_1" },
      fakeDeps({ deleteContext: vi.fn(async () => false) }),
    );
    expect(gone).toEqual({ contextId: "ctx_1", deleted: false });

    const first = await deleteContextImpl(
      fakeCtx(),
      { contextId: "ctx_1" },
      fakeDeps({ deleteContext: vi.fn(async () => true) }),
    );
    expect(first).toEqual({ contextId: "ctx_1", deleted: true });
  });
});

describe("session lifecycle", () => {
  it("createSession rejects a blank idempotency key", async () => {
    await expect(
      createSessionImpl(fakeCtx(), { idempotencyKey: "   " }, fakeDeps()),
    ).rejects.toThrow(/idempotencyKey/);
  });

  it("returns a metadata match without calling create", async () => {
    const existing = session({ sessionId: "sess_match" });
    const createSession = vi.fn();
    const result = await createSessionImpl(
      fakeCtx(),
      { idempotencyKey: "browser-job-42" },
      fakeDeps({ findSession: async () => existing, createSession }),
    );
    expect(createSession).not.toHaveBeenCalled();
    expect(result).toEqual({ ...existing, created: false });
  });

  it("does not replace a terminal idempotency match", async () => {
    const terminal = session({ sessionId: "sess_1", status: "COMPLETED" });
    const createSession = vi.fn();
    const result = await createSessionImpl(
      fakeCtx(),
      { idempotencyKey: "browser-job-42" },
      fakeDeps({ findSession: async () => terminal, createSession }),
    );
    expect(result).toEqual({ ...terminal, created: false });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("creates with the trimmed key and preserved metadata, returning created:true", async () => {
    const createSession = vi.fn(async () => session({ sessionId: "sess_new" }));
    const result = await createSessionImpl(
      fakeCtx(),
      {
        idempotencyKey: " browser-job-42 ",
        userMetadata: { team: "growth" },
      },
      fakeDeps({ findSession: async () => null, createSession }),
    );
    expect(createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "browser-job-42",
        userMetadata: { team: "growth" },
      }),
    );
    expect(result).toEqual({ ...session({ sessionId: "sess_new" }), created: true });
  });

  it("rejects an out-of-range timeout before touching the port", async () => {
    const findSession = vi.fn();
    await expect(
      createSessionImpl(
        fakeCtx(),
        { idempotencyKey: "job", timeoutSeconds: 30 },
        fakeDeps({ findSession }),
      ),
    ).rejects.toThrow(/timeoutSeconds/);
    expect(findSession).not.toHaveBeenCalled();
  });

  it("getSession returns the mapped DTO under read retry", async () => {
    expect(BROWSERBASE_READ_RETRY.maxRetries).toBe(3);
    const result = await getSessionImpl(
      fakeCtx(),
      { sessionId: "sess_1" },
      fakeDeps({ getSession: async () => session({ sessionId: "sess_1" }) }),
    );
    expect(result.sessionId).toBe("sess_1");
  });

  it("closeSession returns unchanged for a terminal session", async () => {
    const closeSession = vi.fn();
    const result = await closeSessionImpl(
      fakeCtx(),
      { sessionId: "sess_1" },
      fakeDeps({
        getSession: async () => session({ status: "COMPLETED" }),
        closeSession,
      }),
    );
    expect(result).toEqual({
      sessionId: "sess_1",
      status: "COMPLETED",
      changed: false,
    });
    expect(closeSession).not.toHaveBeenCalled();
  });

  it("closeSession releases an active session exactly once", async () => {
    const closeSession = vi.fn(async () => session({ status: "COMPLETED" }));
    const result = await closeSessionImpl(
      fakeCtx(),
      { sessionId: "sess_1" },
      fakeDeps({
        getSession: async () => session({ status: "RUNNING" }),
        closeSession,
      }),
    );
    expect(result).toEqual({
      sessionId: "sess_1",
      status: "COMPLETED",
      changed: true,
    });
    expect(closeSession).toHaveBeenCalledTimes(1);
  });
});

// --- Actions and artifacts ----------------------------------------------------

describe("browser actions", () => {
  it("delegates a bounded action sequence with zero retries", async () => {
    expect(BROWSERBASE_NO_RETRY.maxRetries).toBe(0);
    const runActions = vi.fn(async () => [
      {
        index: 0,
        type: "goto" as const,
        url: "https://example.com",
        title: "Example",
        text: null,
      },
    ]);
    const result = await runActionsImpl(
      fakeCtx(),
      {
        sessionId: "sess_1",
        actions: [{ type: "goto", url: "https://example.com" }],
      },
      fakeDeps({ runActions }),
    );
    expect(result.sessionId).toBe("sess_1");
    expect(result.actions).toHaveLength(1);
    expect(runActions).toHaveBeenCalledWith(
      expect.objectContaining({ actionTimeoutMs: 30_000 }),
    );
  });

  it("rejects an empty or oversized action list", async () => {
    await expect(
      runActionsImpl(fakeCtx(), { sessionId: "s", actions: [] }, fakeDeps()),
    ).rejects.toThrow(/1 to 50/);
    const many = Array.from({ length: 51 }, () => ({
      type: "click" as const,
      selector: "a",
    }));
    await expect(
      runActionsImpl(fakeCtx(), { sessionId: "s", actions: many }, fakeDeps()),
    ).rejects.toThrow(/1 to 50/);
  });

  it("rejects an out-of-range action timeout", async () => {
    await expect(
      runActionsImpl(
        fakeCtx(),
        {
          sessionId: "s",
          actions: [{ type: "click", selector: "a" }],
          actionTimeoutMs: 200_000,
        },
        fakeDeps(),
      ),
    ).rejects.toThrow(/actionTimeoutMs/);
  });
});

describe("screenshot capture", () => {
  it("returns bounded base64 for a screenshot under the cap", async () => {
    const bytes = new Uint8Array(100).fill(7);
    const result = await captureScreenshotImpl(
      fakeCtx(),
      { sessionId: "sess_1", format: "png", maxBytes: 128 },
      fakeDeps({ captureScreenshot: async () => bytes }),
    );
    expect(result.screenshot.contentType).toBe("image/png");
    expect(result.screenshot.byteCount).toBe(100);
    expect(result.screenshot.truncated).toBe(false);
    expect(Buffer.from(result.screenshot.base64, "base64").byteLength).toBe(100);
  });

  it("throws before the boundary when a screenshot exceeds the cap", async () => {
    const bytes = new Uint8Array(200);
    await expect(
      captureScreenshotImpl(
        fakeCtx(),
        { sessionId: "sess_1", maxBytes: 128 },
        fakeDeps({ captureScreenshot: async () => bytes }),
      ),
    ).rejects.toThrow(/200 bytes.*128/);
  });

  it("allows quality only for jpeg and only in 0..100", async () => {
    await expect(
      captureScreenshotImpl(
        fakeCtx(),
        { sessionId: "sess_1", format: "png", quality: 80 },
        fakeDeps(),
      ),
    ).rejects.toThrow(/quality is only valid for jpeg/);
    await expect(
      captureScreenshotImpl(
        fakeCtx(),
        { sessionId: "sess_1", format: "jpeg", quality: 150 },
        fakeDeps(),
      ),
    ).rejects.toThrow(/quality must be an integer between 0 and 100/);
  });
});

describe("file transfer", () => {
  it("validates base64 and reports decoded byte counts", async () => {
    const uploadFiles = vi.fn(async () => undefined);
    const result = await uploadFilesImpl(
      fakeCtx(),
      {
        sessionId: "sess_1",
        files: [{ name: "hi.txt", contentType: "text/plain", base64: "aGk=" }],
      },
      fakeDeps({ uploadFiles }),
    );
    expect(result.files).toEqual([
      { name: "hi.txt", contentType: "text/plain", byteCount: 2 },
    ]);
    expect(uploadFiles).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid base64", async () => {
    await expect(
      uploadFilesImpl(
        fakeCtx(),
        {
          sessionId: "sess_1",
          files: [{ name: "bad", contentType: "text/plain", base64: "!!not!!" }],
        },
        fakeDeps(),
      ),
    ).rejects.toThrow(/invalid base64/);
  });

  it("rejects an oversized aggregate before uploading", async () => {
    const uploadFiles = vi.fn();
    await expect(
      uploadFilesImpl(
        fakeCtx(),
        {
          sessionId: "sess_1",
          maxTotalBytes: 4,
          files: [
            { name: "a", contentType: "text/plain", base64: "aGVsbG8=" },
          ],
        },
        fakeDeps({ uploadFiles }),
      ),
    ).rejects.toThrow(/maxTotalBytes limit of 4/);
    expect(uploadFiles).not.toHaveBeenCalled();
  });

  it("listDownloads returns metadata only and caps the limit at 100", async () => {
    const downloads = Array.from({ length: 3 }, (_, i) =>
      download({ downloadId: `dl_${i}`, filename: `f${i}.pdf` }),
    );
    const capped = await listDownloadsImpl(
      fakeCtx(),
      { sessionId: "sess_1", limit: 500 },
      fakeDeps({ listDownloads: async () => downloads }),
    );
    expect(capped.page.limit).toBe(100);
    expect(capped.downloads).toHaveLength(3);
    expect(capped.downloads[0]).not.toHaveProperty("content");

    const dflt = await listDownloadsImpl(
      fakeCtx(),
      { sessionId: "sess_1" },
      fakeDeps({ listDownloads: async () => downloads }),
    );
    expect(dflt.page.limit).toBe(20);
  });

  it("getDownload checks metadata before fetching content", async () => {
    const getDownloadContent = vi.fn();
    await expect(
      getDownloadImpl(
        fakeCtx(),
        { downloadId: "dl_1", maxBytes: 8 },
        fakeDeps({
          getDownloadMetadata: async () => download({ byteCount: 9 }),
          getDownloadContent,
        }),
      ),
    ).rejects.toThrow(/9 bytes.*8/);
    expect(getDownloadContent).not.toHaveBeenCalled();
  });

  it("getDownload returns bounded content when within the cap", async () => {
    const result = await getDownloadImpl(
      fakeCtx(),
      { downloadId: "dl_1", maxBytes: 1024 },
      fakeDeps({
        getDownloadMetadata: async () =>
          download({ byteCount: 3, contentType: "text/plain" }),
        getDownloadContent: async () => new Uint8Array([104, 105, 33]),
      }),
    );
    expect(result.content.contentType).toBe("text/plain");
    expect(result.content.byteCount).toBe(3);
    expect(Buffer.from(result.content.base64, "base64").toString("utf8")).toBe(
      "hi!",
    );
  });
});

// --- Observability ------------------------------------------------------------

describe("session observability", () => {
  it("serializes structured log fields to JSON and bounds them", async () => {
    const raw: RawSessionLog[] = [
      {
        method: "Page.navigate",
        pageId: 1,
        timestamp: 123,
        requestParams: { url: "https://example.com" },
        requestBody: "",
        responseResult: { ok: true },
        responseBody: "",
      },
    ];
    const result = await getSessionLogsImpl(
      fakeCtx(),
      { sessionId: "sess_1" },
      fakeDeps({ getSessionLogs: async () => raw }),
    );
    expect(result.logs[0]!.request.text).toBe(
      JSON.stringify({ url: "https://example.com" }),
    );
    expect(result.logs[0]!.response.text).toBe(JSON.stringify({ ok: true }));
    expect(result.page.limit).toBe(100);
    expect(result.page.available).toBe(1);
    expect(result.page.truncated).toBe(false);
  });

  it("stops adding log records once the aggregate byte cap is reached", async () => {
    const raw: RawSessionLog[] = [
      {
        method: "m",
        pageId: 1,
        timestamp: null,
        requestParams: null,
        requestBody: "x".repeat(50),
        responseResult: null,
        responseBody: "",
      },
      {
        method: "m",
        pageId: 2,
        timestamp: null,
        requestParams: null,
        requestBody: "y".repeat(50),
        responseResult: null,
        responseBody: "",
      },
    ];
    const result = await getSessionLogsImpl(
      fakeCtx(),
      { sessionId: "sess_1", maxBytes: 10 },
      fakeDeps({ getSessionLogs: async () => raw }),
    );
    expect(result.logs).toHaveLength(1);
    expect(result.logs[0]!.request.returnedBytes).toBe(10);
    expect(result.logs[0]!.request.truncated).toBe(true);
    expect(result.page.available).toBe(2);
    expect(result.page.truncated).toBe(true);
  });

  it("replay returns page metadata and playlist URLs, capped at 100", async () => {
    const pages: ReplayPageDTO[] = [
      {
        pageId: "p1",
        startedAt: "1970-01-01T00:00:00.000Z",
        endedAt: "1970-01-01T00:00:01.000Z",
        playlistUrl: "https://cdn.browserbase.com/p1.m3u8",
      },
    ];
    const capped = await getSessionReplayImpl(
      fakeCtx(),
      { sessionId: "sess_1", limit: 500 },
      fakeDeps({ getSessionReplay: async () => pages }),
    );
    expect(capped.page.limit).toBe(100);
    expect(capped.pages[0]!.playlistUrl).toBe(
      "https://cdn.browserbase.com/p1.m3u8",
    );

    const dflt = await getSessionReplayImpl(
      fakeCtx(),
      { sessionId: "sess_1" },
      fakeDeps({ getSessionReplay: async () => pages }),
    );
    expect(dflt.page.limit).toBe(20);
  });
});
