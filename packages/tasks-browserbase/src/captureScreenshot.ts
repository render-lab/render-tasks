import { boundedBinary } from "@render-lab/tasks-core";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_NO_RETRY } from "./retry.js";
import type {
  CaptureScreenshotInput,
  CaptureScreenshotResult,
} from "./types.js";

const DEFAULT_SCREENSHOT_MAX_BYTES = 524_288;

/**
 * Raw implementation of browserbase.captureScreenshot. The port returns raw
 * bytes; this wraps them as all-or-nothing bounded base64 — a screenshot above
 * `maxBytes` throws before it can cross the task boundary rather than returning
 * a misleading partial image.
 */
export async function captureScreenshotImpl(
  ctx: TaskContext,
  input: CaptureScreenshotInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<CaptureScreenshotResult> {
  const format = input.format ?? "png";
  if (input.quality !== undefined) {
    if (format !== "jpeg") {
      throw new Error("quality is only valid for jpeg screenshots.");
    }
    if (
      !Number.isInteger(input.quality) ||
      input.quality < 0 ||
      input.quality > 100
    ) {
      throw new Error(
        `quality must be an integer between 0 and 100, received ` +
          `${input.quality}.`,
      );
    }
  }

  const maxBytes = input.maxBytes ?? DEFAULT_SCREENSHOT_MAX_BYTES;
  const bytes = await deps.browserbase.captureScreenshot(input);
  const contentType = format === "jpeg" ? "image/jpeg" : "image/png";
  return {
    sessionId: input.sessionId,
    screenshot: boundedBinary(bytes, contentType, maxBytes),
  };
}

/**
 * Capture a bounded screenshot.
 *
 * Zero retries: capture is a live-page side effect against an ephemeral
 * connection, so it is never silently replayed.
 */
export const captureScreenshot = task(
  { name: "browserbase.captureScreenshot", retry: BROWSERBASE_NO_RETRY },
  captureScreenshotImpl,
);
