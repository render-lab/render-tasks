import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  captureScreenshotImpl,
  closeSessionImpl,
  createSessionImpl,
  runActionsImpl,
} from "@render-lab/tasks-browserbase";
import {
  createSandboxImpl,
  killSandboxImpl,
  readFileImpl,
  runCodeImpl,
  writeFilesImpl,
} from "@render-lab/tasks-e2b";
import type {
  CaptureScreenshotInput,
  CaptureScreenshotResult,
  CloseSessionResult,
  CreateSessionInput,
  CreateSessionResult,
  RunActionsInput,
  RunActionsResult,
  SessionIdInput,
} from "@render-lab/tasks-browserbase";
import type {
  CreateSandboxInput,
  CreateSandboxResult,
  ReadFileInput,
  ReadFileResult,
  RunCodeInput,
  RunCodeResult,
  SandboxIdInput,
  SandboxLifecycleResult,
  WriteFilesInput,
  WriteFilesResult,
} from "@render-lab/tasks-e2b";
import { loadConfig, type BrowserCodeAgentInput } from "./config.js";

/**
 * Local mirror of the tasks-core `BoundedText` contract. This example depends
 * only on the two vendor packs (not on tasks-core directly), and both packs
 * return exactly this shape; the pipeline maps a successful `ReadFileResult`
 * into it before returning the bounded report.
 */
export interface BoundedText {
  text: string;
  byteCount: number;
  returnedBytes: number;
  maxBytes: number;
  truncated: boolean;
}

export interface BrowserCodeAgentResult {
  url: string;
  sessionId: string;
  sandboxId: string;
  title: string;
  report: BoundedText;
  screenshot: {
    contentType: string;
    byteCount: number;
  };
  browserClosed: boolean;
  sandboxKilled: boolean;
}

/**
 * The seam that keeps orchestration hermetically testable: every package task
 * this workflow composes is reached through one injected method. Tier 1 tests
 * pass adapters around the raw `*Impl` functions with fake vendor ports;
 * production passes `defaultOperations`, which delegates to each package's raw
 * `*Impl` (and thus its durable retry policy when wrapped).
 */
export interface BrowserCodeAgentOps {
  createBrowserSession(input: CreateSessionInput): Promise<CreateSessionResult>;
  runBrowserActions(input: RunActionsInput): Promise<RunActionsResult>;
  captureBrowserScreenshot(
    input: CaptureScreenshotInput,
  ): Promise<CaptureScreenshotResult>;
  closeBrowserSession(input: SessionIdInput): Promise<CloseSessionResult>;
  createCodeSandbox(input: CreateSandboxInput): Promise<CreateSandboxResult>;
  writeSandboxFiles(input: WriteFilesInput): Promise<WriteFilesResult>;
  runSandboxCode(input: RunCodeInput): Promise<RunCodeResult>;
  readSandboxFile(input: ReadFileInput): Promise<ReadFileResult>;
  killCodeSandbox(input: SandboxIdInput): Promise<SandboxLifecycleResult>;
}

// A factory, not a constant: each impl now needs the calling task's context.
const defaultOperations = (ctx: TaskContext): BrowserCodeAgentOps => ({
  createBrowserSession: (input) => createSessionImpl(ctx, input),
  runBrowserActions: (input) => runActionsImpl(ctx, input),
  captureBrowserScreenshot: (input) => captureScreenshotImpl(ctx, input),
  closeBrowserSession: (input) => closeSessionImpl(ctx, input),
  createCodeSandbox: (input) => createSandboxImpl(ctx, input),
  writeSandboxFiles: (input) => writeFilesImpl(ctx, input),
  runSandboxCode: (input) => runCodeImpl(ctx, input),
  readSandboxFile: (input) => readFileImpl(ctx, input),
  killCodeSandbox: (input) => killSandboxImpl(ctx, input),
});

// Bounded-output budgets. Each keeps a task result well under the 4 MB workflow
// argument/result cap; the total handoff stays under ~1 MiB.
const BROWSER_TEXT_MAX_BYTES = 262_144;
const SCREENSHOT_MAX_BYTES = 524_288;
const WRITE_TOTAL_MAX_BYTES = 1_048_576;
const CODE_OUTPUT_MAX_BYTES = 65_536;
const REPORT_MAX_BYTES = 262_144;

/**
 * browserCodeAgent.run — the demo workflow. Composes the Browserbase and E2B
 * packs into one durable pipeline that transfers ONLY bounded JSON between
 * vendors:
 *
 *   1. browserbase.createSession    idempotent, keepAlive so each task reconnects
 *   2. browserbase.runActions       goto the URL, extract bounded text
 *   3. browserbase.captureScreenshot capped PNG (all-or-nothing base64)
 *   4. e2b.createSandbox            idempotent code sandbox
 *   5. e2b.writeFiles               stage /work/page.json + /work/screenshot.png
 *   6. e2b.runCode                  analysis reads the files, writes the report
 *   7. e2b.readFile                 read the capped /work/report.md BEFORE cleanup
 *   8. cleanup                      kill the sandbox + close the session (finally)
 *
 * The Browserbase screenshot base64 and extracted text move to E2B through
 * `writeFiles`; the analysis code receives only file paths. There is no
 * `tasks-storage` dependency — the report is read out before both ephemeral
 * vendor resources are torn down.
 */
export async function runPipeline(
  ctx: TaskContext,
  input: BrowserCodeAgentInput = {},
  ops: BrowserCodeAgentOps = defaultOperations(ctx),
): Promise<BrowserCodeAgentResult> {
  const config = loadConfig(input);
  const browserKey = `${config.idempotencyKey}:browser`;
  const sandboxKey = `${config.idempotencyKey}:sandbox`;

  // keepAlive so every browser task can reconnect to the same session over CDP.
  const session = await ops.createBrowserSession({
    idempotencyKey: browserKey,
    keepAlive: true,
  });

  let sandbox: CreateSandboxResult | null = null;
  let core: {
    sandboxId: string;
    title: string;
    report: BoundedText;
    screenshot: { contentType: string; byteCount: number };
  } | null = null;
  let sandboxKilled = false;
  let browserClosed = false;

  try {
    // 2) Navigate and extract bounded text from the target selector.
    const actions = await ops.runBrowserActions({
      sessionId: session.sessionId,
      actions: [
        { type: "goto", url: config.url },
        { type: "extractText", selector: config.selector, maxBytes: BROWSER_TEXT_MAX_BYTES },
      ],
    });
    const title = actions.actions.at(-1)?.title ?? "";
    const extracted = actions.actions.find((a) => a.type === "extractText")?.text;

    // 3) Capture a capped screenshot as all-or-nothing bounded base64.
    const capture = await ops.captureBrowserScreenshot({
      sessionId: session.sessionId,
      format: "png",
      maxBytes: SCREENSHOT_MAX_BYTES,
    });

    // 4) Bring up the code sandbox.
    sandbox = await ops.createCodeSandbox({ idempotencyKey: sandboxKey });

    // 5) Stage the bounded page JSON and the exact screenshot base64 as files.
    //    The screenshot base64 is written verbatim — the same bytes Browserbase
    //    returned — so nothing lossy happens in the handoff.
    const pagePayload = JSON.stringify(
      { url: config.url, title, text: extracted?.text ?? "" },
      null,
      2,
    );
    await ops.writeSandboxFiles({
      sandboxId: sandbox.sandboxId,
      maxTotalBytes: WRITE_TOTAL_MAX_BYTES,
      files: [
        { path: "/work/page.json", encoding: "utf8", content: pagePayload },
        {
          path: "/work/screenshot.png",
          encoding: "base64",
          content: capture.screenshot.base64,
        },
      ],
    });

    // 6) Run the analysis. It reads the staged files and writes /work/report.md;
    //    it receives only file paths, never the text or screenshot inline.
    const execution = await ops.runSandboxCode({
      sandboxId: sandbox.sandboxId,
      code: config.analysisCode,
      language: "python",
      maxOutputBytes: CODE_OUTPUT_MAX_BYTES,
    });
    if (execution.error) {
      throw new Error(
        `Analysis code failed: ${execution.error.name}: ${execution.error.value}`,
      );
    }

    // 7) Read the capped report BEFORE any cleanup so it survives teardown.
    const reportFile = await ops.readSandboxFile({
      sandboxId: sandbox.sandboxId,
      path: "/work/report.md",
      maxBytes: REPORT_MAX_BYTES,
    });
    const report: BoundedText = {
      text: reportFile.content,
      byteCount: reportFile.byteCount,
      returnedBytes: reportFile.returnedBytes,
      maxBytes: reportFile.maxBytes,
      truncated: false,
    };

    core = {
      sandboxId: sandbox.sandboxId,
      title,
      report,
      screenshot: {
        contentType: capture.screenshot.contentType,
        byteCount: capture.screenshot.byteCount,
      },
    };
  } finally {
    // 8) Cleanup always runs. If the main path threw, that error propagates
    //    after this block; cleanup failures are logged, never masking it.
    if (sandbox) {
      try {
        const killed = await ops.killCodeSandbox({ sandboxId: sandbox.sandboxId });
        sandboxKilled = killed.status === "killed";
      } catch (err) {
        console.error(`Failed to kill E2B sandbox ${sandbox.sandboxId}:`, err);
      }
    }
    try {
      await ops.closeBrowserSession({ sessionId: session.sessionId });
      browserClosed = true;
    } catch (err) {
      console.error(
        `Failed to close Browserbase session ${session.sessionId}:`,
        err,
      );
    }
  }

  // Only reached when the main path succeeded, so `core` is populated.
  return {
    url: config.url,
    sessionId: session.sessionId,
    sandboxId: core!.sandboxId,
    title: core!.title,
    report: core!.report,
    screenshot: core!.screenshot,
    browserClosed,
    sandboxKilled,
  };
}

/**
 * browserCodeAgent.run — wrapped durable task. Importing this module registers
 * it and, transitively, every browserbase.* and e2b.* task it composes into the
 * shared TaskRegistry.
 */
export const run = task(
  { name: "browserCodeAgent.run" },
  (ctx: TaskContext, input: BrowserCodeAgentInput = {}) => runPipeline(ctx, input),
);
