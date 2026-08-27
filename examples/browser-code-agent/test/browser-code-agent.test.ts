import { fakeCtx } from "@render-lab/test-utils";
import { Buffer } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import {
  captureScreenshotImpl,
  closeSessionImpl,
  createSessionImpl,
  runActionsImpl,
  type BrowserbasePort,
  type SessionDTO,
} from "@render-lab/tasks-browserbase";
import {
  createSandboxImpl,
  killSandboxImpl,
  readFileImpl,
  runCodeImpl,
  writeFilesImpl,
  type E2BPort,
  type SandboxDTO,
  type WriteFileInput,
} from "@render-lab/tasks-e2b";
import { DEFAULT_ANALYSIS_CODE, loadConfig } from "../src/config.js";
import {
  runPipeline,
  type BrowserCodeAgentOps,
} from "../src/pipeline.js";

// --- Fixtures ---------------------------------------------------------------

// An 8-byte PNG magic header stands in for the captured screenshot.
const SCREENSHOT_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const SCREENSHOT_BASE64 = Buffer.from(SCREENSHOT_BYTES).toString("base64");
const EXTRACTED_TEXT = "Example Domain\nThis domain is for use in examples.";
const REPORT_CONTENT = "# Page report\n\n- URL: https://example.com\n- Word count: 4\n";
const REPORT_BYTES = Buffer.byteLength(REPORT_CONTENT);

function sessionDTO(over: Partial<SessionDTO> = {}): SessionDTO {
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
    expiresAt: "2026-07-13T06:00:00.000Z",
    ...over,
  };
}

function sandboxDTO(over: Partial<SandboxDTO> = {}): SandboxDTO {
  return {
    sandboxId: "sbx_1",
    templateId: "code-interpreter-v1",
    status: "running",
    startedAt: "2026-07-13T00:00:00.000Z",
    endAt: "2026-07-13T01:00:00.000Z",
    metadata: {},
    ...over,
  };
}

// Full port stubs: any method the pipeline is not expected to touch throws.
function fakeBrowserbase(over: Partial<BrowserbasePort>): BrowserbasePort {
  const unexpected =
    (name: string) =>
    async (): Promise<never> => {
      throw new Error(`unexpected BrowserbasePort.${name} call`);
    };
  return {
    createContext: unexpected("createContext"),
    deleteContext: unexpected("deleteContext"),
    findSession: unexpected("findSession"),
    createSession: unexpected("createSession"),
    getSession: unexpected("getSession"),
    closeSession: unexpected("closeSession"),
    runActions: unexpected("runActions"),
    captureScreenshot: unexpected("captureScreenshot"),
    uploadFiles: unexpected("uploadFiles"),
    listDownloads: unexpected("listDownloads"),
    getDownloadMetadata: unexpected("getDownloadMetadata"),
    getDownloadContent: unexpected("getDownloadContent"),
    getSessionLogs: unexpected("getSessionLogs"),
    getSessionReplay: unexpected("getSessionReplay"),
    ...over,
  };
}

function fakeE2B(over: Partial<E2BPort>): E2BPort {
  const unexpected =
    (name: string) =>
    async (): Promise<never> => {
      throw new Error(`unexpected E2BPort.${name} call`);
    };
  return {
    findSandbox: unexpected("findSandbox"),
    createSandbox: unexpected("createSandbox"),
    getSandbox: unexpected("getSandbox"),
    pauseSandbox: unexpected("pauseSandbox"),
    resumeSandbox: unexpected("resumeSandbox"),
    killSandbox: unexpected("killSandbox"),
    runCommand: unexpected("runCommand"),
    runCode: unexpected("runCode"),
    writeFiles: unexpected("writeFiles"),
    readFileInfo: unexpected("readFileInfo"),
    readFile: unexpected("readFile"),
    listFiles: unexpected("listFiles"),
    getSandboxLogs: unexpected("getSandboxLogs"),
    getSandboxMetrics: unexpected("getSandboxMetrics"),
    ...over,
  };
}

// Build ops that wrap the REAL raw *Impl functions around injected fake ports,
// so the test exercises the whole data path — not a re-implementation of it.
function makeOps(browserbase: BrowserbasePort, e2b: E2BPort): BrowserCodeAgentOps {
  return {
    createBrowserSession: (input) => createSessionImpl(fakeCtx(), input, { browserbase }),
    runBrowserActions: (input) => runActionsImpl(fakeCtx(), input, { browserbase }),
    captureBrowserScreenshot: (input) => captureScreenshotImpl(fakeCtx(), input, { browserbase }),
    closeBrowserSession: (input) => closeSessionImpl(fakeCtx(), input, { browserbase }),
    createCodeSandbox: (input) => createSandboxImpl(fakeCtx(), input, { e2b }),
    writeSandboxFiles: (input) => writeFilesImpl(fakeCtx(), input, { e2b }),
    runSandboxCode: (input) => runCodeImpl(fakeCtx(), input, { e2b }),
    readSandboxFile: (input) => readFileImpl(fakeCtx(), input, { e2b }),
    killCodeSandbox: (input) => killSandboxImpl(fakeCtx(), input, { e2b }),
  };
}

// --- Tests ------------------------------------------------------------------

describe("browser-code-agent config", () => {
  it("applies the documented defaults", () => {
    const cfg = loadConfig({}, {});
    expect(cfg.url).toBe("https://example.com");
    expect(cfg.selector).toBe("body");
    expect(cfg.analysisCode).toBe(DEFAULT_ANALYSIS_CODE);
    expect(cfg.idempotencyKey).toMatch(/^[0-9a-f]{64}$/);
  });

  it("lets input override the environment", () => {
    const cfg = loadConfig(
      { url: "https://input.example", selector: "main" },
      { BROWSER_CODE_URL: "https://env.example", BROWSER_CODE_SELECTOR: "article" },
    );
    expect(cfg.url).toBe("https://input.example");
    expect(cfg.selector).toBe("main");
  });

  it("derives a stable idempotency key from url and selector", () => {
    const a = loadConfig({ url: "https://a.example", selector: "body" }, {});
    const b = loadConfig({ url: "https://a.example", selector: "body" }, {});
    const c = loadConfig({ url: "https://a.example", selector: "main" }, {});
    expect(a.idempotencyKey).toBe(b.idempotencyKey);
    expect(a.idempotencyKey).not.toBe(c.idempotencyKey);
  });
});

describe("browser-code-agent composition", () => {
  it("extracts, screenshots, analyzes, reports, and cleans up both vendors", async () => {
    const runActions = vi.fn(async (input) =>
      input.actions.map((action: { type: string; maxBytes?: number }, index: number) => ({
        index,
        type: action.type,
        url: "https://example.com/",
        title: "Example Domain",
        text:
          action.type === "extractText"
            ? {
                text: EXTRACTED_TEXT,
                byteCount: Buffer.byteLength(EXTRACTED_TEXT),
                returnedBytes: Buffer.byteLength(EXTRACTED_TEXT),
                maxBytes: action.maxBytes ?? 262_144,
                truncated: false,
              }
            : null,
      })),
    );
    const createSession = vi.fn(async () => sessionDTO({ status: "RUNNING" }));
    const captureScreenshot = vi.fn(async () => SCREENSHOT_BYTES);
    const closeSession = vi.fn(async () => sessionDTO({ status: "COMPLETED" }));

    const browserbase = fakeBrowserbase({
      findSession: async () => null,
      createSession,
      runActions,
      captureScreenshot,
      getSession: async () => sessionDTO({ status: "RUNNING" }),
      closeSession,
    });

    let writtenFiles: WriteFileInput[] = [];
    const writeFiles = vi.fn(async (_sandboxId: string, files: WriteFileInput[]) => {
      writtenFiles = files;
      return files.map((f) => ({
        path: f.path,
        byteCount:
          f.encoding === "base64"
            ? Buffer.from(f.content, "base64").byteLength
            : Buffer.byteLength(f.content),
      }));
    });
    const createSandbox = vi.fn(async () => sandboxDTO());
    const runCode = vi.fn(async () => ({
      executionCount: 1,
      textResults: [],
      artifacts: [],
      stdout: "report written\n",
      stderr: "",
      error: null,
    }));
    const readFileInfo = vi.fn(async () => ({ size: REPORT_BYTES }));
    const readFile = vi.fn(async () => REPORT_CONTENT);
    const killSandbox = vi.fn(async () => true);

    const e2b = fakeE2B({
      findSandbox: async () => null,
      createSandbox,
      writeFiles,
      runCode,
      readFileInfo,
      readFile,
      killSandbox,
    });

    const result = await runPipeline(
      fakeCtx(),
      { url: "https://example.com", selector: "body" },
      makeOps(browserbase, e2b),
    );

    // The pipeline returns the capped report and screenshot metadata only.
    expect(result.url).toBe("https://example.com");
    expect(result.sessionId).toBe("sess_1");
    expect(result.sandboxId).toBe("sbx_1");
    expect(result.title).toBe("Example Domain");
    expect(result.report.text).toBe(REPORT_CONTENT);
    expect(result.report.byteCount).toBe(REPORT_BYTES);
    expect(result.report.truncated).toBe(false);
    expect(result.screenshot).toEqual({
      contentType: "image/png",
      byteCount: SCREENSHOT_BYTES.byteLength,
    });
    expect(result.browserClosed).toBe(true);
    expect(result.sandboxKilled).toBe(true);

    // Idempotency keys are derived per vendor.
    expect(createSession.mock.calls[0]![0].idempotencyKey).toMatch(/:browser$/);
    expect(createSession.mock.calls[0]![0].keepAlive).toBe(true);
    expect(createSandbox.mock.calls[0]![0].idempotencyKey).toMatch(/:sandbox$/);

    // The screenshot written to the sandbox is the EXACT bounded base64.
    const screenshotFile = writtenFiles.find((f) => f.path === "/work/screenshot.png");
    expect(screenshotFile?.encoding).toBe("base64");
    expect(screenshotFile?.content).toBe(SCREENSHOT_BASE64);

    // The page JSON carries the extracted text; nothing large is inlined.
    const pageFile = writtenFiles.find((f) => f.path === "/work/page.json");
    const page = JSON.parse(pageFile!.content) as { url: string; title: string; text: string };
    expect(page.text).toBe(EXTRACTED_TEXT);
    expect(page.title).toBe("Example Domain");

    // The analysis receives ONLY file paths — never the screenshot base64 or the
    // extracted text inline.
    const executedCode = runCode.mock.calls[0]![0].code;
    expect(executedCode).toContain("/work/page.json");
    expect(executedCode).not.toContain(SCREENSHOT_BASE64);
    expect(executedCode).not.toContain(EXTRACTED_TEXT);

    // The report is read out BEFORE the sandbox is torn down, and both cleanup
    // calls run.
    expect(readFile).toHaveBeenCalledTimes(1);
    expect(killSandbox).toHaveBeenCalledTimes(1);
    expect(closeSession).toHaveBeenCalledTimes(1);
    expect(readFile.mock.invocationCallOrder[0]!).toBeLessThan(
      killSandbox.mock.invocationCallOrder[0]!,
    );
  });

  it("still tears down both vendors when the analysis fails, preserving the error", async () => {
    const killSandbox = vi.fn(async () => true);
    const closeSession = vi.fn(async () => sessionDTO({ status: "COMPLETED" }));

    const browserbase = fakeBrowserbase({
      findSession: async () => null,
      createSession: async () => sessionDTO({ status: "RUNNING" }),
      runActions: async (input) =>
        input.actions.map((action, index) => ({
          index,
          type: action.type,
          url: "https://example.com/",
          title: "Example Domain",
          text:
            action.type === "extractText"
              ? {
                  text: EXTRACTED_TEXT,
                  byteCount: Buffer.byteLength(EXTRACTED_TEXT),
                  returnedBytes: Buffer.byteLength(EXTRACTED_TEXT),
                  maxBytes: 262_144,
                  truncated: false,
                }
              : null,
        })),
      captureScreenshot: async () => SCREENSHOT_BYTES,
      getSession: async () => sessionDTO({ status: "RUNNING" }),
      closeSession,
    });

    const readFile = vi.fn();
    const e2b = fakeE2B({
      findSandbox: async () => null,
      createSandbox: async () => sandboxDTO(),
      writeFiles: async (_sandboxId, files) =>
        files.map((f) => ({ path: f.path, byteCount: Buffer.byteLength(f.content) })),
      runCode: async () => ({
        executionCount: 1,
        textResults: [],
        artifacts: [],
        stdout: "",
        stderr: "Traceback...",
        error: { name: "KeyError", value: "'text'", traceback: "Traceback..." },
      }),
      readFile,
      killSandbox,
    });

    await expect(
      runPipeline(fakeCtx(), { url: "https://example.com" }, makeOps(browserbase, e2b)),
    ).rejects.toThrow(/Analysis code failed: KeyError/);

    // Report was never read, but both cleanup calls still ran.
    expect(readFile).not.toHaveBeenCalled();
    expect(killSandbox).toHaveBeenCalledTimes(1);
    expect(closeSession).toHaveBeenCalledTimes(1);
  });
});
