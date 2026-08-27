import { fakeCtx } from "@render-lab/test-utils";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createContextImpl } from "../src/createContext.js";
import { deleteContextImpl } from "../src/deleteContext.js";
import { createSessionImpl } from "../src/createSession.js";
import { closeSessionImpl } from "../src/closeSession.js";
import { runActionsImpl } from "../src/runActions.js";
import { captureScreenshotImpl } from "../src/captureScreenshot.js";
import { getSessionLogsImpl } from "../src/getSessionLogs.js";
import { getSessionReplayImpl } from "../src/getSessionReplay.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real BROWSERBASE_API_KEY (and,
// if the key can't infer it, BROWSERBASE_PROJECT_ID) are set. It drives the
// default port against Browserbase and always cleans up in `finally`.
describe.skipIf(!process.env.RUN_LIVE)("browserbase live", () => {
  it("runs a full session lifecycle against example.com", async () => {
    const { contextId } = await createContextImpl(fakeCtx(), {});
    let sessionId: string | undefined;
    try {
      const created = await createSessionImpl(fakeCtx(), {
        idempotencyKey: `live-${randomUUID()}`,
        contextId,
        keepAlive: true,
      });
      sessionId = created.sessionId;

      const actions = await runActionsImpl(fakeCtx(), {
        sessionId,
        actions: [
          { type: "goto", url: "https://example.com" },
          { type: "extractText", selector: "h1", maxBytes: 4_096 },
        ],
      });
      const extracted = actions.actions.at(-1)?.text;
      expect(extracted?.text).toContain("Example Domain");

      const shot = await captureScreenshotImpl(fakeCtx(), {
        sessionId,
        format: "png",
        maxBytes: 524_288,
      });
      expect(shot.screenshot.byteCount).toBeGreaterThan(0);

      const closed = await closeSessionImpl(fakeCtx(), { sessionId });
      expect(closed.sessionId).toBe(sessionId);

      const logs = await getSessionLogsImpl(fakeCtx(), { sessionId });
      expect(Array.isArray(logs.logs)).toBe(true);

      const replay = await getSessionReplayImpl(fakeCtx(), { sessionId });
      expect(Array.isArray(replay.pages)).toBe(true);
    } finally {
      await deleteContextImpl(fakeCtx(), { contextId });
    }
  });
});
