import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { E2BDeps, E2BPort, SandboxDTO } from "../src/index.js";
import {
  E2B_NO_RETRY,
  createSandboxImpl,
  getSandboxImpl,
  getSandboxLogsImpl,
  getSandboxMetricsImpl,
  killSandboxImpl,
  listFilesImpl,
  pauseSandboxImpl,
  readFileImpl,
  resumeSandboxImpl,
  runCodeImpl,
  runCommandImpl,
  writeFilesImpl,
} from "../src/index.js";

/** A JSON `SandboxDTO`, as the port would already have mapped it. */
function sandbox(over: Partial<SandboxDTO> = {}): SandboxDTO {
  return {
    sandboxId: "sbx_1",
    templateId: "code-interpreter-v1",
    status: "running",
    startedAt: "2026-07-13T10:00:00.000Z",
    endAt: "2026-07-13T11:00:00.000Z",
    metadata: {},
    ...over,
  };
}

/** Build E2BDeps from a partial port; unspecified methods throw if reached. */
function fakeDeps(over: Partial<E2BPort> = {}): E2BDeps {
  const notImplemented = (name: string) => () => {
    throw new Error(`unexpected call: ${name}`);
  };
  const port = {
    findSandbox: over.findSandbox ?? (notImplemented("findSandbox") as E2BPort["findSandbox"]),
    createSandbox: over.createSandbox ?? (notImplemented("createSandbox") as E2BPort["createSandbox"]),
    getSandbox: over.getSandbox ?? (notImplemented("getSandbox") as E2BPort["getSandbox"]),
    pauseSandbox: over.pauseSandbox ?? (notImplemented("pauseSandbox") as E2BPort["pauseSandbox"]),
    resumeSandbox: over.resumeSandbox ?? (notImplemented("resumeSandbox") as E2BPort["resumeSandbox"]),
    killSandbox: over.killSandbox ?? (notImplemented("killSandbox") as E2BPort["killSandbox"]),
    runCommand: over.runCommand ?? (notImplemented("runCommand") as E2BPort["runCommand"]),
    runCode: over.runCode ?? (notImplemented("runCode") as E2BPort["runCode"]),
    writeFiles: over.writeFiles ?? (notImplemented("writeFiles") as E2BPort["writeFiles"]),
    readFileInfo: over.readFileInfo ?? (notImplemented("readFileInfo") as E2BPort["readFileInfo"]),
    readFile: over.readFile ?? (notImplemented("readFile") as E2BPort["readFile"]),
    listFiles: over.listFiles ?? (notImplemented("listFiles") as E2BPort["listFiles"]),
    getSandboxLogs: over.getSandboxLogs ?? (notImplemented("getSandboxLogs") as E2BPort["getSandboxLogs"]),
    getSandboxMetrics: over.getSandboxMetrics ?? (notImplemented("getSandboxMetrics") as E2BPort["getSandboxMetrics"]),
  } satisfies E2BPort;
  return { e2b: port };
}

describe("createSandbox", () => {
  it("rejects a blank idempotency key", async () => {
    await expect(
      createSandboxImpl(fakeCtx(), { idempotencyKey: "  " }, fakeDeps()),
    ).rejects.toThrow(/idempotencyKey/);
  });

  it("finds an existing sandbox by idempotency key without creating", async () => {
    const existing = sandbox({ sandboxId: "sbx_1", status: "paused" });
    const findSandbox = vi.fn(async () => existing);
    const createSandbox = vi.fn();
    const result = await createSandboxImpl(
      fakeCtx(),
      { idempotencyKey: "job-42", template: "code-interpreter-v1" },
      fakeDeps({ findSandbox, createSandbox: createSandbox as never }),
    );
    expect(createSandbox).not.toHaveBeenCalled();
    expect(result).toEqual({ ...existing, created: false });
  });

  it("creates a new sandbox when none matches the key", async () => {
    const created = sandbox({ sandboxId: "sbx_new" });
    const findSandbox = vi.fn(async () => null);
    const createSandbox = vi.fn(async () => created);
    const result = await createSandboxImpl(
      fakeCtx(),
      { idempotencyKey: "job-9" },
      fakeDeps({ findSandbox, createSandbox }),
    );
    expect(createSandbox).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ...created, created: true });
  });
});

describe("getSandbox", () => {
  it("returns the mapped JSON DTO", async () => {
    const dto = sandbox();
    const result = await getSandboxImpl(
      fakeCtx(),
      { sandboxId: "sbx_1" },
      fakeDeps({ getSandbox: async () => dto }),
    );
    expect(result).toEqual(dto);
  });
});

describe("pause / resume / kill", () => {
  it("normalizes an already-paused sandbox to changed: false and forwards keepMemory", async () => {
    const pauseSandbox = vi.fn(async () => false);
    const result = await pauseSandboxImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", keepMemory: false },
      fakeDeps({ pauseSandbox }),
    );
    expect(result).toEqual({ sandboxId: "sbx_1", status: "paused", changed: false });
    expect(pauseSandbox).toHaveBeenCalledWith("sbx_1", false);
  });

  it("defaults keepMemory to true when unset", async () => {
    const pauseSandbox = vi.fn(async () => true);
    await pauseSandboxImpl(fakeCtx(), { sandboxId: "sbx_1" }, fakeDeps({ pauseSandbox }));
    expect(pauseSandbox).toHaveBeenCalledWith("sbx_1", true);
  });

  it("resume reconnects and reports running / changed", async () => {
    const resumeSandbox = vi.fn(async () => undefined);
    const result = await resumeSandboxImpl(
      fakeCtx(),
      { sandboxId: "sbx_1" },
      fakeDeps({ resumeSandbox }),
    );
    expect(result).toEqual({ sandboxId: "sbx_1", status: "running", changed: true });
    expect(resumeSandbox).toHaveBeenCalledWith("sbx_1");
  });

  it("normalizes a not-found kill to changed: false", async () => {
    const result = await killSandboxImpl(
      fakeCtx(),
      { sandboxId: "sbx_1" },
      fakeDeps({ killSandbox: async () => false }),
    );
    expect(result).toEqual({ sandboxId: "sbx_1", status: "killed", changed: false });
  });
});

describe("runCommand", () => {
  it("delegates once and truncates stdout / stderr independently", async () => {
    const runCommand = vi.fn(async () => ({ exitCode: 0, stdout: "hello", stderr: "world!!" }));
    const result = await runCommandImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", command: "echo hi", maxOutputBytes: 3 },
      fakeDeps({ runCommand }),
    );
    expect(runCommand).toHaveBeenCalledTimes(1);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toEqual({
      text: "hel",
      byteCount: 5,
      returnedBytes: 3,
      maxBytes: 3,
      truncated: true,
    });
    expect(result.stderr.text).toBe("wor");
    expect(result.stderr.truncated).toBe(true);
  });

  it("does not hide a repeated command behind retries", () => {
    expect(E2B_NO_RETRY.maxRetries).toBe(0);
  });
});

describe("runCode", () => {
  it("maps text, PNG/JPEG artifacts, streams, execution count, and error to JSON", async () => {
    const runCode = vi.fn(async () => ({
      executionCount: 3,
      textResults: ["hello"],
      artifacts: [
        { contentType: "image/png" as const, bytes: new Uint8Array([1, 2, 3]) },
        { contentType: "image/jpeg" as const, bytes: new Uint8Array([9, 8]) },
      ],
      stdout: "out",
      stderr: "err",
      error: { name: "ValueError", value: "bad", traceback: "trace" },
    }));
    const result = await runCodeImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", code: "print(1)" },
      fakeDeps({ runCode }),
    );
    expect(result.executionCount).toBe(3);
    expect(result.textResults[0]!.text).toBe("hello");
    expect(result.artifacts).toHaveLength(2);
    expect(result.artifacts[0]).toEqual({
      index: 0,
      content: {
        base64: Buffer.from([1, 2, 3]).toString("base64"),
        contentType: "image/png",
        byteCount: 3,
        maxBytes: 524_288,
        truncated: false,
      },
    });
    expect(result.artifacts[1]!.content.contentType).toBe("image/jpeg");
    expect(result.stdout.text).toBe("out");
    expect(result.stderr.text).toBe("err");
    expect(result.error).toEqual({
      name: "ValueError",
      value: "bad",
      traceback: {
        text: "trace",
        byteCount: 5,
        returnedBytes: 5,
        maxBytes: 65_536,
        truncated: false,
      },
    });
  });

  it("rejects an artifact larger than maxArtifactBytes with sandbox guidance", async () => {
    const runCode = vi.fn(async () => ({
      executionCount: null,
      textResults: [],
      artifacts: [{ contentType: "image/png" as const, bytes: new Uint8Array(9) }],
      stdout: "",
      stderr: "",
      error: null,
    }));
    await expect(
      runCodeImpl(
        fakeCtx(),
        { sandboxId: "sbx_1", code: "plot()", maxArtifactBytes: 8 },
        fakeDeps({ runCode }),
      ),
    ).rejects.toThrow(/artifact 0 is 9 bytes.*maxArtifactBytes.*8/);
  });
});

describe("writeFiles", () => {
  it("decodes base64, reports byte counts, and delegates once", async () => {
    const writeFiles = vi.fn(async () => [
      { path: "/a.txt", byteCount: 3 },
      { path: "/b.bin", byteCount: 5 },
    ]);
    const result = await writeFilesImpl(
      fakeCtx(),
      {
        sandboxId: "sbx_1",
        files: [
          { path: "/a.txt", encoding: "utf8", content: "abc" },
          { path: "/b.bin", encoding: "base64", content: Buffer.from("hello").toString("base64") },
        ],
      },
      fakeDeps({ writeFiles }),
    );
    expect(writeFiles).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      sandboxId: "sbx_1",
      files: [
        { path: "/a.txt", byteCount: 3 },
        { path: "/b.bin", byteCount: 5 },
      ],
    });
  });

  it("rejects duplicate paths before delegating", async () => {
    const writeFiles = vi.fn();
    await expect(
      writeFilesImpl(
        fakeCtx(),
        {
          sandboxId: "sbx_1",
          files: [
            { path: "/dup", encoding: "utf8", content: "a" },
            { path: "/dup", encoding: "utf8", content: "b" },
          ],
        },
        fakeDeps({ writeFiles: writeFiles as never }),
      ),
    ).rejects.toThrow(/duplicate/);
    expect(writeFiles).not.toHaveBeenCalled();
  });

  it("rejects an aggregate size above maxTotalBytes before delegating", async () => {
    const writeFiles = vi.fn();
    await expect(
      writeFilesImpl(
        fakeCtx(),
        {
          sandboxId: "sbx_1",
          maxTotalBytes: 4,
          files: [{ path: "/big.txt", encoding: "utf8", content: "abcdef" }],
        },
        fakeDeps({ writeFiles: writeFiles as never }),
      ),
    ).rejects.toThrow(/6 bytes.*maxTotalBytes.*4/);
    expect(writeFiles).not.toHaveBeenCalled();
  });
});

describe("readFile", () => {
  it("checks file size before reading", async () => {
    const readFile = vi.fn();
    await expect(
      readFileImpl(
        fakeCtx(),
        { sandboxId: "sbx_1", path: "/tmp/large.bin", maxBytes: 8 },
        fakeDeps({
          readFileInfo: async () => ({ size: 9 }),
          readFile: readFile as never,
        }),
      ),
    ).rejects.toThrow(/9 bytes.*maxBytes.*8/);
    expect(readFile).not.toHaveBeenCalled();
  });

  it("reads a within-limit file as utf8 and reports truncated: false", async () => {
    const result = await readFileImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", path: "/tmp/ok.txt" },
      fakeDeps({
        readFileInfo: async () => ({ size: 3 }),
        readFile: async () => "abc",
      }),
    );
    expect(result).toEqual({
      sandboxId: "sbx_1",
      path: "/tmp/ok.txt",
      encoding: "utf8",
      content: "abc",
      byteCount: 3,
      returnedBytes: 3,
      maxBytes: 262_144,
      truncated: false,
    });
  });
});

describe("listFiles", () => {
  it("caps the page at the requested limit and reports truncation", async () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({
      name: `f${i}`,
      path: `/f${i}`,
      type: "file" as const,
      size: 1,
    }));
    const result = await listFilesImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", path: "/", limit: 2 },
      fakeDeps({ listFiles: async () => entries }),
    );
    expect(result.entries).toHaveLength(2);
    expect(result.page).toEqual({ returned: 2, available: 5, limit: 2, truncated: true });
  });

  it("caps limit at 1,000", async () => {
    const listFiles = vi.fn(async () => []);
    const result = await listFilesImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", path: "/", limit: 5_000 },
      fakeDeps({ listFiles }),
    );
    expect(result.page.limit).toBe(1_000);
  });
});

describe("getSandboxLogs", () => {
  it("caps limit at 1,000, exposes the cursor, and reports the page", async () => {
    const getSandboxLogs = vi.fn(async () => ({
      logs: [
        { timestamp: "2026-07-13T10:00:00Z", level: "info" as const, message: "a", logger: null },
        { timestamp: "2026-07-13T10:00:01Z", level: "warn" as const, message: "b", logger: "x" },
      ],
      cursor: 7,
    }));
    const result = await getSandboxLogsImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", limit: 5_000 },
      fakeDeps({ getSandboxLogs }),
    );
    expect(getSandboxLogs.mock.calls[0]![0].limit).toBe(1_000);
    expect(result.cursor).toBe(7);
    expect(result.logs).toHaveLength(2);
    expect(result.logs[0]!.message.text).toBe("a");
    expect(result.page).toEqual({ returned: 2, available: 2, limit: 1_000, truncated: false });
  });

  it("bounds each message to its share of the byte budget", async () => {
    const getSandboxLogs = vi.fn(async () => ({
      logs: [{ timestamp: "t", level: "info" as const, message: "hello world", logger: null }],
      cursor: null,
    }));
    const result = await getSandboxLogsImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", limit: 1, maxBytes: 5 },
      fakeDeps({ getSandboxLogs }),
    );
    expect(result.logs[0]!.message).toEqual({
      text: "hello",
      byteCount: 11,
      returnedBytes: 5,
      maxBytes: 5,
      truncated: true,
    });
  });
});

describe("getSandboxMetrics", () => {
  it("sorts by timestamp ascending, slices to the limit, and reports truncation", async () => {
    const point = (timestamp: string) => ({
      timestamp,
      cpuUsedPct: 1,
      cpuCount: 1,
      memoryUsedBytes: 1,
      memoryTotalBytes: 2,
      diskUsedBytes: 1,
      diskTotalBytes: 2,
    });
    const getSandboxMetrics = vi.fn(async () => [
      point("2026-07-13T10:00:02Z"),
      point("2026-07-13T10:00:00Z"),
      point("2026-07-13T10:00:01Z"),
    ]);
    const result = await getSandboxMetricsImpl(
      fakeCtx(),
      { sandboxId: "sbx_1", limit: 2 },
      fakeDeps({ getSandboxMetrics }),
    );
    expect(result.metrics.map((m) => m.timestamp)).toEqual([
      "2026-07-13T10:00:00Z",
      "2026-07-13T10:00:01Z",
    ]);
    expect(result.page).toEqual({ returned: 2, available: 3, limit: 2, truncated: true });
  });
});
