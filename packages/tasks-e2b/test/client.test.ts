import { afterEach, describe, expect, it, vi } from "vitest";
import { boundedBinary, boundedText } from "@render-lab/tasks-core";
import {
  IDEMPOTENCY_METADATA_KEY,
  e2bPort,
  type E2BSandboxSdk,
} from "../src/client.js";

const STARTED = new Date("2026-07-13T10:00:00.000Z");
const ENDS = new Date("2026-07-13T11:00:00.000Z");

/** A raw vendor `SandboxInfo`-shaped object (dates as `Date`, vendor `state`). */
function info(over: Partial<Record<string, unknown>> = {}) {
  return {
    sandboxId: "sbx_1",
    templateId: "code-interpreter-v1",
    metadata: { [IDEMPOTENCY_METADATA_KEY]: "job-1" },
    startedAt: STARTED,
    endAt: ENDS,
    state: "running",
    ...over,
  };
}

/** Build a fake SDK; unspecified methods throw if a test reaches them. */
function fakeSdk(over: Partial<E2BSandboxSdk> = {}): E2BSandboxSdk {
  const notImplemented = (name: string) => () => {
    throw new Error(`unexpected call: ${name}`);
  };
  return {
    list: over.list ?? (notImplemented("list") as E2BSandboxSdk["list"]),
    create: over.create ?? (notImplemented("create") as E2BSandboxSdk["create"]),
    connect: over.connect ?? (notImplemented("connect") as E2BSandboxSdk["connect"]),
    getInfo: over.getInfo ?? (notImplemented("getInfo") as E2BSandboxSdk["getInfo"]),
    kill: over.kill ?? (notImplemented("kill") as E2BSandboxSdk["kill"]),
    pause: over.pause ?? (notImplemented("pause") as E2BSandboxSdk["pause"]),
    getMetrics:
      over.getMetrics ?? (notImplemented("getMetrics") as E2BSandboxSdk["getMetrics"]),
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lazy credential read", () => {
  it("does not read E2B_API_KEY at construction, only on first use", async () => {
    vi.stubEnv("E2B_API_KEY", "");
    const list = vi.fn();
    // Constructing the port must not throw even with no credential present.
    const port = e2bPort({ sdk: fakeSdk({ list: list as never }) });
    await expect(port.findSandbox("job-1")).rejects.toThrow(/E2B_API_KEY/);
    // The credential guard fires before any SDK call.
    expect(list).not.toHaveBeenCalled();
  });
});

describe("findSandbox", () => {
  it("filters by the reserved idempotency metadata key and maps dates to ISO", async () => {
    const nextItems = vi.fn(async () => [info({ state: "paused" })]);
    const list = vi.fn(() => ({ nextItems }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ list: list as never }) });

    const result = await port.findSandbox("job-1");

    const arg = list.mock.calls[0]![0] as Record<string, any>;
    expect(arg.query).toEqual({
      metadata: { [IDEMPOTENCY_METADATA_KEY]: "job-1" },
      state: ["running", "paused"],
    });
    expect(arg.limit).toBe(2);
    expect(arg.apiKey).toBe("k");
    // Vendor SDK retries are off: no retry option is ever passed.
    expect(arg).not.toHaveProperty("maxRetries");
    expect(result).toEqual({
      sandboxId: "sbx_1",
      templateId: "code-interpreter-v1",
      status: "paused",
      startedAt: STARTED.toISOString(),
      endAt: ENDS.toISOString(),
      metadata: { [IDEMPOTENCY_METADATA_KEY]: "job-1" },
    });
  });

  it("returns null when no sandbox matches", async () => {
    const port = e2bPort({
      apiKey: "k",
      sdk: fakeSdk({ list: (() => ({ nextItems: async () => [] })) as never }),
    });
    expect(await port.findSandbox("missing")).toBeNull();
  });
});

describe("createSandbox", () => {
  it("overwrites a caller-supplied reserved key and preserves other metadata", async () => {
    const create = vi.fn(async () => ({ sandboxId: "sbx_new" }));
    const getInfo = vi.fn(async () => info({ sandboxId: "sbx_new" }));
    const port = e2bPort({
      apiKey: "k",
      sdk: fakeSdk({ create: create as never, getInfo: getInfo as never }),
    });

    const result = await port.createSandbox({
      idempotencyKey: "job-9",
      template: "code-interpreter-v1",
      metadata: { foo: "bar", [IDEMPOTENCY_METADATA_KEY]: "attacker" },
    });

    const arg = create.mock.calls[0]![0] as Record<string, any>;
    expect(arg.metadata).toEqual({ foo: "bar", [IDEMPOTENCY_METADATA_KEY]: "job-9" });
    expect(arg.apiKey).toBe("k");
    expect(arg).not.toHaveProperty("maxRetries");
    expect(result.sandboxId).toBe("sbx_new");
    expect(result.startedAt).toBe(STARTED.toISOString());
  });
});

describe("getSandbox", () => {
  it("maps the vendor info to a JSON DTO", async () => {
    const port = e2bPort({
      apiKey: "k",
      sdk: fakeSdk({ getInfo: (async () => info()) as never }),
    });
    expect(await port.getSandbox("sbx_1")).toEqual({
      sandboxId: "sbx_1",
      templateId: "code-interpreter-v1",
      status: "running",
      startedAt: STARTED.toISOString(),
      endAt: ENDS.toISOString(),
      metadata: { [IDEMPOTENCY_METADATA_KEY]: "job-1" },
    });
  });
});

describe("pause / resume / kill", () => {
  it("passes keepMemory through to pause and returns the vendor boolean", async () => {
    const pause = vi.fn(async () => false);
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ pause: pause as never }) });
    expect(await port.pauseSandbox("sbx_1", false)).toBe(false);
    expect((pause.mock.calls[0]![1] as Record<string, unknown>).keepMemory).toBe(false);
  });

  it("resume reconnects and resolves void", async () => {
    const connect = vi.fn(async () => ({ sandboxId: "sbx_1" }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });
    await expect(port.resumeSandbox("sbx_1")).resolves.toBeUndefined();
    expect(connect).toHaveBeenCalledWith("sbx_1", expect.objectContaining({ apiKey: "k" }));
  });

  it("kill returns the vendor boolean", async () => {
    const port = e2bPort({
      apiKey: "k",
      sdk: fakeSdk({ kill: (async () => true) as never }),
    });
    expect(await port.killSandbox("sbx_1")).toBe(true);
  });
});

describe("runCommand", () => {
  it("delegates once and returns the exit code, stdout, and stderr", async () => {
    const run = vi.fn(async () => ({ exitCode: 0, stdout: "out", stderr: "" }));
    const connect = vi.fn(async () => ({ commands: { run } }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });

    const result = await port.runCommand({
      sandboxId: "sbx_1",
      command: "echo hi",
      cwd: "/tmp",
      envs: { A: "1" },
      timeoutMs: 5_000,
    });

    expect(result).toEqual({ exitCode: 0, stdout: "out", stderr: "" });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![1]).toEqual({ cwd: "/tmp", envs: { A: "1" }, timeoutMs: 5_000 });
  });

  it("maps a non-zero-exit error into a result instead of throwing", async () => {
    const run = vi.fn(async () => {
      throw { exitCode: 2, stdout: "partial", stderr: "boom" };
    });
    const connect = vi.fn(async () => ({ commands: { run } }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });

    expect(await port.runCommand({ sandboxId: "sbx_1", command: "false" })).toEqual({
      exitCode: 2,
      stdout: "partial",
      stderr: "boom",
    });
  });
});

describe("runCode", () => {
  it("maps text, PNG/JPEG artifacts, logs, error, and execution count", async () => {
    const pngB64 = Buffer.from([1, 2, 3]).toString("base64");
    const jpegB64 = Buffer.from([9, 8]).toString("base64");
    const runCode = vi.fn(async () => ({
      results: [
        { text: "hello" },
        { png: pngB64 },
        { jpeg: jpegB64 },
        { html: "<b>dropped</b>" },
      ],
      logs: { stdout: ["a", "b"], stderr: ["e"] },
      error: { name: "ValueError", value: "bad", traceback: "trace" },
      executionCount: 3,
    }));
    const connect = vi.fn(async () => ({ runCode }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });

    const result = await port.runCode({ sandboxId: "sbx_1", code: "print(1)" });

    expect(result.textResults).toEqual(["hello"]);
    expect(result.artifacts).toHaveLength(2);
    expect(result.artifacts[0]!.contentType).toBe("image/png");
    expect([...result.artifacts[0]!.bytes]).toEqual([1, 2, 3]);
    expect(result.artifacts[1]!.contentType).toBe("image/jpeg");
    expect([...result.artifacts[1]!.bytes]).toEqual([9, 8]);
    expect(result.stdout).toBe("ab");
    expect(result.stderr).toBe("e");
    expect(result.error).toEqual({ name: "ValueError", value: "bad", traceback: "trace" });
    expect(result.executionCount).toBe(3);
  });
});

describe("writeFiles", () => {
  it("decodes base64 entries, reports byte counts, and leaves utf8 as text", async () => {
    const writeFiles = vi.fn(async () => undefined);
    const connect = vi.fn(async () => ({ files: { writeFiles } }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });

    const result = await port.writeFiles("sbx_1", [
      { path: "/a.txt", encoding: "utf8", content: "abc" },
      { path: "/b.bin", encoding: "base64", content: Buffer.from("hello").toString("base64") },
    ]);

    expect(result).toEqual([
      { path: "/a.txt", byteCount: 3 },
      { path: "/b.bin", byteCount: 5 },
    ]);
    const written = writeFiles.mock.calls[0]![0] as Array<{ path: string; data: unknown }>;
    expect(written[0]!.data).toBe("abc");
    expect(Buffer.isBuffer(written[1]!.data)).toBe(true);
    expect((written[1]!.data as Buffer).toString("utf8")).toBe("hello");
  });
});

describe("readFile / readFileInfo", () => {
  it("returns file size without reading contents", async () => {
    const getInfo = vi.fn(async () => ({ size: 42 }));
    const connect = vi.fn(async () => ({ files: { getInfo } }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });
    expect(await port.readFileInfo("sbx_1", "/x")).toEqual({ size: 42 });
  });

  it("reads utf8 as text", async () => {
    const read = vi.fn(async () => "the text");
    const connect = vi.fn(async () => ({ files: { read } }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });
    expect(await port.readFile("sbx_1", "/x", "utf8")).toBe("the text");
    expect(read.mock.calls[0]![1]).toEqual({ format: "text" });
  });

  it("reads base64 by requesting bytes and encoding them", async () => {
    const read = vi.fn(async () => new Uint8Array([1, 2, 3]));
    const connect = vi.fn(async () => ({ files: { read } }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });
    expect(await port.readFile("sbx_1", "/x", "base64")).toBe(
      Buffer.from([1, 2, 3]).toString("base64"),
    );
    expect(read.mock.calls[0]![1]).toEqual({ format: "bytes" });
  });
});

describe("listFiles", () => {
  it("maps vendor entry types, marks symlinks, and defaults unknown types to other", async () => {
    const list = vi.fn(async () => [
      { name: "a", path: "/a", type: "file", size: 10 },
      { name: "d", path: "/d", type: "dir" },
      { name: "l", path: "/l", type: "file", size: 1, symlinkTarget: "/a" },
      { name: "u", path: "/u" },
    ]);
    const connect = vi.fn(async () => ({ files: { list } }));
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ connect: connect as never }) });

    expect(await port.listFiles("sbx_1", "/")).toEqual([
      { name: "a", path: "/a", type: "file", size: 10 },
      { name: "d", path: "/d", type: "directory", size: 0 },
      { name: "l", path: "/l", type: "symlink", size: 1 },
      { name: "u", path: "/u", type: "other", size: 0 },
    ]);
  });
});

describe("getSandboxLogs", () => {
  it("calls the logs endpoint with the API key header and maps the response", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      async text() {
        return "";
      },
      async json() {
        return {
          logs: [{ timestamp: "2026-07-13T10:00:00Z", level: "WARNING", message: "m", logger: "x" }],
          nextCursor: 5,
        };
      },
    }));
    const port = e2bPort({ apiKey: "k", apiUrl: "https://api.example.test", fetchImpl });

    const result = await port.getSandboxLogs({ sandboxId: "sbx 1", limit: 10, level: "warn" });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toContain("https://api.example.test/v2/sandboxes/sbx%201/logs");
    expect(url).toContain("limit=10");
    expect((init as { headers: Record<string, string> }).headers["X-API-Key"]).toBe("k");
    expect(result.cursor).toBe(5);
    expect(result.logs[0]).toEqual({
      timestamp: "2026-07-13T10:00:00Z",
      level: "warn",
      message: "m",
      logger: "x",
    });
  });

  it("throws on a non-ok logs response so the durable retry can fire", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 503,
      async text() {
        return "";
      },
      async json() {
        return {};
      },
    }));
    const port = e2bPort({ apiKey: "k", apiUrl: "https://api.example.test", fetchImpl });
    await expect(port.getSandboxLogs({ sandboxId: "sbx_1" })).rejects.toThrow(/503/);
  });
});

describe("getSandboxMetrics", () => {
  it("maps dates to ISO, renames byte fields, and passes start/end as Date", async () => {
    const getMetrics = vi.fn(async () => [
      {
        timestamp: STARTED,
        cpuUsedPct: 12,
        cpuCount: 2,
        memUsed: 100,
        memTotal: 200,
        diskUsed: 300,
        diskTotal: 400,
      },
    ]);
    const port = e2bPort({ apiKey: "k", sdk: fakeSdk({ getMetrics: getMetrics as never }) });

    const result = await port.getSandboxMetrics(
      "sbx_1",
      "2026-07-13T10:00:00.000Z",
      "2026-07-13T11:00:00.000Z",
    );

    expect(result).toEqual([
      {
        timestamp: STARTED.toISOString(),
        cpuUsedPct: 12,
        cpuCount: 2,
        memoryUsedBytes: 100,
        memoryTotalBytes: 200,
        diskUsedBytes: 300,
        diskTotalBytes: 400,
      },
    ]);
    const opts = getMetrics.mock.calls[0]![1] as { start?: Date; end?: Date };
    expect(opts.start).toBeInstanceOf(Date);
    expect(opts.end).toBeInstanceOf(Date);
  });
});

// The port returns raw text/bytes; the e2b task impls wrap every output in these
// shared bounded helpers (ADR-0020) so no result can exceed its byte budget.
// This guards the contract the impls depend on at the pack boundary.
describe("bounded output contract", () => {
  it("truncates text on a UTF-8 code-point boundary", () => {
    expect(boundedText("a😀b", 5)).toEqual({
      text: "a😀",
      byteCount: 6,
      returnedBytes: 5,
      maxBytes: 5,
      truncated: true,
    });
  });

  it("rejects an oversized binary artifact rather than truncating it", () => {
    expect(() => boundedBinary(new Uint8Array(9), "image/png", 8)).toThrow(/9 bytes.*8/);
  });
});
