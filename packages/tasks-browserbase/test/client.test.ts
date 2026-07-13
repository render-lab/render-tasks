import { describe, expect, it, vi } from "vitest";
import {
  IDEMPOTENCY_METADATA_KEY,
  browserbasePort,
  type BrowserbasePortOptions,
  type BrowserbaseSDK,
} from "../src/client.js";

// --- Structural fakes ---------------------------------------------------------

function fakeSession(overrides: Record<string, unknown> = {}) {
  return {
    id: "sess_1",
    projectId: "proj_1",
    status: "RUNNING",
    region: "us-west-2",
    keepAlive: false,
    createdAt: "2026-07-13T00:00:00.000Z",
    updatedAt: "2026-07-13T00:00:00.000Z",
    startedAt: "2026-07-13T00:00:00.000Z",
    expiresAt: "2026-07-13T01:00:00.000Z",
    ...overrides,
  };
}

// A permissive fake SDK: every method is a vi.fn with a sane default the test
// can override. Cast to BrowserbaseSDK because it structurally satisfies the
// slice the port calls.
function fakeSdk(over: {
  sessions?: Partial<Record<string, ReturnType<typeof vi.fn>>>;
  contexts?: Partial<Record<string, ReturnType<typeof vi.fn>>>;
} = {}) {
  const sessions = {
    create: vi.fn(async () => fakeSession()),
    retrieve: vi.fn(async () => fakeSession()),
    update: vi.fn(async () => fakeSession({ status: "COMPLETED" })),
    list: vi.fn(async () => []),
    debug: vi.fn(async () => ({ wsUrl: "ws://debug" })),
    logs: { list: vi.fn(async () => []) },
    replays: { retrieve: vi.fn(async () => ({ pages: [] })) },
    downloads: { list: vi.fn() },
    uploads: { create: vi.fn(async () => ({ message: "ok" })) },
    ...over.sessions,
  };
  const contexts = {
    create: vi.fn(async () => ({ id: "ctx_1" })),
    delete: vi.fn(async () => undefined),
    ...over.contexts,
  };
  return { sessions, contexts } as unknown as BrowserbaseSDK;
}

function makePort(
  opts: {
    sdk?: BrowserbaseSDK;
    env?: NodeJS.ProcessEnv;
    connectOverCDP?: BrowserbasePortOptions["connectOverCDP"];
  } = {},
) {
  const sdk = opts.sdk ?? fakeSdk();
  const createClient = vi.fn(() => sdk);
  const port = browserbasePort({
    env: opts.env ?? { BROWSERBASE_API_KEY: "bb_test" },
    createClient,
    connectOverCDP: opts.connectOverCDP,
  });
  return { port, sdk, createClient };
}

// A minimal Playwright page/browser the port drives over CDP.
function fakeBrowser(pageOverrides: Record<string, unknown> = {}) {
  const close = vi.fn(async () => undefined);
  const page = {
    goto: vi.fn(async () => undefined),
    locator: vi.fn(() => ({
      click: vi.fn(async () => undefined),
      fill: vi.fn(async () => undefined),
      press: vi.fn(async () => undefined),
      selectOption: vi.fn(async () => undefined),
      waitFor: vi.fn(async () => undefined),
      innerText: vi.fn(async () => "text"),
    })),
    keyboard: { press: vi.fn(async () => undefined) },
    screenshot: vi.fn(async () => new Uint8Array([1, 2, 3])),
    url: vi.fn(() => "https://example.com"),
    title: vi.fn(async () => "Example"),
    ...pageOverrides,
  };
  const browser = {
    contexts: () => [{ pages: () => [page] }],
    close,
  };
  return { browser, page, close };
}

describe("browserbasePort", () => {
  it("does not read the credential or build the SDK at construction", async () => {
    const createClient = vi.fn(() => fakeSdk());
    const port = browserbasePort({ env: {}, createClient });

    // Building the port must not construct the vendor client.
    expect(createClient).not.toHaveBeenCalled();

    await expect(port.getSession("sess_1")).rejects.toThrow(
      /BROWSERBASE_API_KEY/,
    );
    // The missing-credential error fires before the SDK is constructed.
    expect(createClient).not.toHaveBeenCalled();
  });

  it("constructs the SDK once, lazily, with vendor retries disabled", async () => {
    const { port, createClient } = makePort();

    await port.getSession("sess_1");
    await port.getSession("sess_2");

    expect(createClient).toHaveBeenCalledTimes(1);
    expect(createClient).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "bb_test", maxRetries: 0 }),
    );
  });

  it("maps an SDK session to a JSON DTO with ISO dates", async () => {
    const sdk = fakeSdk({
      sessions: {
        retrieve: vi.fn(async () =>
          fakeSession({
            createdAt: new Date("2026-07-13T00:00:00.000Z"),
            contextId: undefined,
          }),
        ),
      },
    });
    const { port } = makePort({ sdk });

    await expect(port.getSession("sess_1")).resolves.toEqual({
      sessionId: "sess_1",
      projectId: "proj_1",
      status: "RUNNING",
      contextId: null,
      region: "us-west-2",
      keepAlive: false,
      createdAt: "2026-07-13T00:00:00.000Z",
      updatedAt: "2026-07-13T00:00:00.000Z",
      startedAt: "2026-07-13T00:00:00.000Z",
      expiresAt: "2026-07-13T01:00:00.000Z",
    });
  });

  it("stores the idempotency key in reserved metadata, overwriting any caller value", async () => {
    const create = vi.fn(async () => fakeSession());
    const sdk = fakeSdk({ sessions: { create } });
    const { port } = makePort({ sdk });

    await port.createSession({
      idempotencyKey: "browser-job-42",
      userMetadata: { team: "growth", [IDEMPOTENCY_METADATA_KEY]: "spoofed" },
    });

    const body = create.mock.calls[0]![0] as {
      userMetadata: Record<string, string>;
    };
    expect(body.userMetadata).toEqual({
      team: "growth",
      [IDEMPOTENCY_METADATA_KEY]: "browser-job-42",
    });
  });

  it("falls back to BROWSERBASE_PROJECT_ID from the environment", async () => {
    const create = vi.fn(async () => fakeSession());
    const ctxCreate = vi.fn(async () => ({ id: "ctx_1" }));
    const sdk = fakeSdk({
      sessions: { create },
      contexts: { create: ctxCreate },
    });
    const { port } = makePort({
      sdk,
      env: { BROWSERBASE_API_KEY: "bb_test", BROWSERBASE_PROJECT_ID: "proj_env" },
    });

    await port.createSession({ idempotencyKey: "job-1" });
    await port.createContext();

    expect((create.mock.calls[0]![0] as { projectId?: string }).projectId).toBe(
      "proj_env",
    );
    expect(ctxCreate).toHaveBeenCalledWith({ projectId: "proj_env" });
  });

  it("queries findSession by the reserved metadata key and returns null on no match", async () => {
    const list = vi.fn(async () => []);
    const sdk = fakeSdk({ sessions: { list } });
    const { port } = makePort({ sdk });

    await expect(port.findSession("job-1")).resolves.toBeNull();
    expect(list).toHaveBeenCalledWith({
      q: `user_metadata['${IDEMPOTENCY_METADATA_KEY}']:'job-1'`,
    });
  });

  it("normalizes a 404 context delete to deleted:false and reports true otherwise", async () => {
    const notFound = fakeSdk({
      contexts: {
        delete: vi.fn(async () => {
          throw Object.assign(new Error("not found"), { status: 404 });
        }),
      },
    });
    const ok = fakeSdk();

    await expect(makePort({ sdk: notFound }).port.deleteContext("ctx_1")).resolves.toBe(
      false,
    );
    await expect(makePort({ sdk: ok }).port.deleteContext("ctx_1")).resolves.toBe(
      true,
    );
  });

  it("closes the CDP connection in finally even when an action throws", async () => {
    const { browser, close } = fakeBrowser({
      goto: vi.fn(async () => {
        throw new Error("navigation failed");
      }),
    });
    const { port } = makePort({
      connectOverCDP: vi.fn(async () => browser as never),
    });

    await expect(
      port.runActions({
        sessionId: "sess_1",
        actions: [{ type: "goto", url: "https://example.com" }],
      }),
    ).rejects.toThrow(/navigation failed/);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("bounds extractText and closes the connection", async () => {
    const { browser, close } = fakeBrowser({
      locator: vi.fn(() => ({
        click: vi.fn(),
        fill: vi.fn(),
        press: vi.fn(),
        selectOption: vi.fn(),
        waitFor: vi.fn(),
        innerText: vi.fn(async () => "x".repeat(100)),
      })),
    });
    const { port } = makePort({
      connectOverCDP: vi.fn(async () => browser as never),
    });

    const results = await port.runActions({
      sessionId: "sess_1",
      actions: [{ type: "extractText", selector: "h1", maxBytes: 10 }],
    });

    expect(results[0]!.text).toEqual({
      text: "x".repeat(10),
      byteCount: 100,
      returnedBytes: 10,
      maxBytes: 10,
      truncated: true,
    });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("returns raw screenshot bytes and closes the connection", async () => {
    const { browser, page, close } = fakeBrowser();
    const { port } = makePort({
      connectOverCDP: vi.fn(async () => browser as never),
    });

    const bytes = await port.captureScreenshot({
      sessionId: "sess_1",
      format: "png",
    });

    expect(Array.from(bytes)).toEqual([1, 2, 3]);
    expect(page.screenshot).toHaveBeenCalledWith(
      expect.objectContaining({ type: "png", fullPage: false }),
    );
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("serializes raw session logs without leaking vendor objects", async () => {
    const sdk = fakeSdk({
      sessions: {
        logs: {
          list: vi.fn(async () => [
            {
              method: "Page.navigate",
              pageId: 1,
              timestamp: 123,
              request: { params: { url: "https://example.com" }, rawBody: "req" },
              response: { result: { ok: true }, rawBody: "res" },
            },
          ]),
        } as never,
      },
    });
    const { port } = makePort({ sdk });

    await expect(port.getSessionLogs("sess_1")).resolves.toEqual([
      {
        method: "Page.navigate",
        pageId: 1,
        timestamp: 123,
        requestParams: { url: "https://example.com" },
        requestBody: "req",
        responseResult: { ok: true },
        responseBody: "res",
      },
    ]);
  });

  it("maps replay pages to ISO timestamps and playlist URLs only", async () => {
    const sdk = fakeSdk({
      sessions: {
        replays: {
          retrieve: vi.fn(async () => ({
            pages: [
              {
                pageId: "p1",
                startTimeMs: 0,
                endTimeMs: 1000,
                url: "https://cdn.browserbase.com/p1.m3u8",
              },
            ],
          })),
        } as never,
      },
    });
    const { port } = makePort({ sdk });

    await expect(port.getSessionReplay("sess_1")).resolves.toEqual([
      {
        pageId: "p1",
        startedAt: "1970-01-01T00:00:00.000Z",
        endedAt: "1970-01-01T00:00:01.000Z",
        playlistUrl: "https://cdn.browserbase.com/p1.m3u8",
      },
    ]);
  });

  it("enumerates and extracts session downloads from the zip archive", async () => {
    // A minimal stored (method 0) zip with one file "note.txt" -> "hi".
    const archive = buildStoredZip("note.txt", Buffer.from("hi", "utf8"));
    const sdk = fakeSdk({
      sessions: {
        downloads: {
          list: vi.fn(async () => ({
            arrayBuffer: async () =>
              archive.buffer.slice(
                archive.byteOffset,
                archive.byteOffset + archive.byteLength,
              ),
          })),
        } as never,
      },
    });
    const { port } = makePort({ sdk });

    const downloads = await port.listDownloads({ sessionId: "sess_1" });
    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.filename).toBe("note.txt");
    expect(downloads[0]!.byteCount).toBe(2);
    expect(downloads[0]!.contentType).toBe("text/plain");

    const content = await port.getDownloadContent(downloads[0]!.downloadId);
    expect(Buffer.from(content).toString("utf8")).toBe("hi");
  });
});

// Build a tiny valid ZIP (single stored entry) so the download test exercises
// the real central-directory reader without a fixture file.
function buildStoredZip(name: string, data: Buffer): Buffer {
  const nameBuf = Buffer.from(name, "utf8");
  const crc = crc32(data);

  const local = Buffer.alloc(30 + nameBuf.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // version needed
  local.writeUInt16LE(0, 6); // flags
  local.writeUInt16LE(0, 8); // method 0 (stored)
  local.writeUInt16LE(0, 10); // mod time
  local.writeUInt16LE(0, 12); // mod date
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18); // compressed size
  local.writeUInt32LE(data.length, 22); // uncompressed size
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28); // extra length
  nameBuf.copy(local, 30);

  const localHeaderOffset = 0;
  const fileData = data;

  const central = Buffer.alloc(46 + nameBuf.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10); // method 0
  central.writeUInt16LE(0, 12);
  central.writeUInt16LE(0, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(localHeaderOffset, 42);
  nameBuf.copy(central, 46);

  const centralOffset = local.length + fileData.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(centralOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([local, fileData, central, eocd]);
}

function crc32(buf: Buffer): number {
  let crc = ~0;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (~crc >>> 0);
}
