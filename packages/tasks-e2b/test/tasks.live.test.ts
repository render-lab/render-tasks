import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { createSandboxImpl } from "../src/createSandbox.js";
import { killSandboxImpl } from "../src/killSandbox.js";
import { writeFilesImpl } from "../src/writeFiles.js";
import { readFileImpl } from "../src/readFile.js";
import { runCommandImpl } from "../src/runCommand.js";
import { getSandboxMetricsImpl } from "../src/getSandboxMetrics.js";
import { getSandboxLogsImpl } from "../src/getSandboxLogs.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real E2B_API_KEY are set. It
// exercises the default port end-to-end against a real sandbox and always kills
// the sandbox in `finally`, since a live sandbox is a billed resource.
describe.skipIf(!process.env.RUN_LIVE)("e2b live", () => {
  it(
    "creates a sandbox, round-trips a file, runs a command, and reads observability",
    async () => {
      const idempotencyKey = `wave-2-live-${Date.now()}`;
      const created = await createSandboxImpl(fakeCtx(), { idempotencyKey });
      const sandboxId = created.sandboxId;
      try {
        expect(created.created).toBe(true);
        expect(sandboxId.length).toBeGreaterThan(0);

        const written = await writeFilesImpl(fakeCtx(), {
          sandboxId,
          files: [{ path: "/tmp/wave-2.txt", encoding: "utf8", content: "wave-2" }],
        });
        expect(written.files[0]!.byteCount).toBe(6);

        const read = await readFileImpl(fakeCtx(), { sandboxId, path: "/tmp/wave-2.txt" });
        expect(read.content).toBe("wave-2");
        expect(read.truncated).toBe(false);

        const command = await runCommandImpl(fakeCtx(), { sandboxId, command: "printf wave-2" });
        expect(command.exitCode).toBe(0);
        expect(command.stdout.text).toContain("wave-2");

        const metrics = await getSandboxMetricsImpl(fakeCtx(), { sandboxId });
        expect(Array.isArray(metrics.metrics)).toBe(true);

        const logs = await getSandboxLogsImpl(fakeCtx(), { sandboxId });
        expect(Array.isArray(logs.logs)).toBe(true);
      } finally {
        await killSandboxImpl(fakeCtx(), { sandboxId });
      }
    },
    120_000,
  );
});
