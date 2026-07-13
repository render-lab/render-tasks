import { Sandbox } from "@e2b/code-interpreter";
import type { FetchLike } from "@render-lab/tasks-core";
import type {
  CreateSandboxInput,
  FileEntryDTO,
  GetSandboxLogsInput,
  LogLevel,
  RawCodeExecution,
  RunCodeInput,
  RunCommandInput,
  SandboxDTO,
  SandboxMetricDTO,
  WriteFileInput,
} from "./types.js";

export type { FetchLike };

/**
 * Metadata key the pack reserves on every sandbox it creates. `createSandbox`
 * stores the caller's `idempotencyKey` here and `findSandbox` filters on it, so
 * a lifecycle retry after a lost response re-finds the sandbox instead of
 * spawning a second. Callers cannot override it — `createSandbox` overwrites
 * any user metadata under this key.
 */
export const IDEMPOTENCY_METADATA_KEY = "_render_tasks_idempotency_key";

/** Default E2B API base used only for the direct-`fetch` logs endpoint. */
const DEFAULT_API_URL = "https://api.e2b.app";

/**
 * The slice of E2B the tasks need, expressed in JSON-friendly terms. Impls
 * depend on this port so they can be unit-tested with a structural fake; the
 * default implementation reconnects to a sandbox for every operation via the
 * `@e2b/code-interpreter` SDK. Every method returns plain data (strings,
 * numbers, `Uint8Array`) — never a raw `Sandbox`, `Execution`, or vendor error.
 */
export interface E2BPort {
  findSandbox(idempotencyKey: string): Promise<SandboxDTO | null>;
  createSandbox(input: CreateSandboxInput): Promise<SandboxDTO>;
  getSandbox(sandboxId: string): Promise<SandboxDTO>;
  pauseSandbox(sandboxId: string, keepMemory: boolean): Promise<boolean>;
  resumeSandbox(sandboxId: string): Promise<void>;
  killSandbox(sandboxId: string): Promise<boolean>;
  runCommand(input: RunCommandInput): Promise<{
    exitCode: number;
    stdout: string;
    stderr: string;
  }>;
  runCode(input: RunCodeInput): Promise<RawCodeExecution>;
  writeFiles(
    sandboxId: string,
    files: WriteFileInput[],
  ): Promise<Array<{ path: string; byteCount: number }>>;
  readFileInfo(sandboxId: string, path: string): Promise<{ size: number }>;
  readFile(
    sandboxId: string,
    path: string,
    encoding: "utf8" | "base64",
  ): Promise<string>;
  listFiles(sandboxId: string, path: string): Promise<FileEntryDTO[]>;
  getSandboxLogs(input: GetSandboxLogsInput): Promise<{
    logs: Array<{
      timestamp: string;
      level: LogLevel;
      message: string;
      logger: string | null;
    }>;
    cursor: number | null;
  }>;
  getSandboxMetrics(
    sandboxId: string,
    start?: string,
    end?: string,
  ): Promise<SandboxMetricDTO[]>;
}

export interface E2BDeps {
  e2b: E2BPort;
}

// --- Structural SDK seam ---------------------------------------------------
//
// The port talks to E2B only through these shapes so it never leaks a real
// `Sandbox` type into a DTO and so tests can inject a plain fake. The default
// port binds them to the real `@e2b/code-interpreter` `Sandbox` via a single
// cast; the fake in client.test.ts implements the same surface.

/** Connection fields the SDK reads on every operation (credentials, endpoint). */
interface E2BApiOpts {
  apiKey?: string;
  apiUrl?: string;
  requestTimeoutMs?: number;
}

/** Raw vendor sandbox info — dates are `Date`, state is the vendor enum. */
interface SandboxInfoLike {
  sandboxId: string;
  templateId: string;
  metadata?: Record<string, string>;
  startedAt: Date;
  endAt: Date;
  state: "running" | "paused";
}

/** Raw vendor metrics sample — timestamp is a `Date`, sizes are bytes. */
interface SandboxMetricsLike {
  timestamp: Date;
  cpuUsedPct: number;
  cpuCount: number;
  memUsed: number;
  memTotal: number;
  diskUsed: number;
  diskTotal: number;
}

/** Raw vendor command result; a non-zero exit throws an error of this shape. */
interface CommandResultLike {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/** One result cell from a code execution — text plus optional base64 images. */
interface ResultLike {
  text?: string;
  png?: string;
  jpeg?: string;
}

/** Raw vendor code execution. `logs.stdout/stderr` are line arrays. */
interface ExecutionLike {
  results: ResultLike[];
  logs: { stdout: string[]; stderr: string[] };
  error?: { name: string; value: string; traceback: string };
  executionCount?: number;
}

/** Raw vendor filesystem entry. Vendor `type` is `"file"` / `"dir"` only. */
interface EntryInfoLike {
  name: string;
  path: string;
  type?: "file" | "dir";
  size?: number;
  symlinkTarget?: string;
}

interface E2BSandboxInstance {
  readonly sandboxId: string;
  commands: {
    run(
      cmd: string,
      opts?: {
        cwd?: string;
        envs?: Record<string, string>;
        timeoutMs?: number;
      },
    ): Promise<CommandResultLike>;
  };
  runCode(
    code: string,
    opts?: {
      language?: string;
      envs?: Record<string, string>;
      timeoutMs?: number;
    },
  ): Promise<ExecutionLike>;
  files: {
    writeFiles(
      files: Array<{ path: string; data: string | Uint8Array }>,
    ): Promise<unknown>;
    read(path: string, opts: { format: "text" | "bytes" }): Promise<string | Uint8Array>;
    getInfo(path: string): Promise<{ size: number }>;
    list(path: string): Promise<EntryInfoLike[]>;
  };
}

export interface E2BSandboxSdk {
  list(
    opts: E2BApiOpts & {
      query?: {
        metadata?: Record<string, string>;
        state?: Array<"running" | "paused">;
      };
      limit?: number;
    },
  ): { nextItems(): Promise<SandboxInfoLike[]> };
  create(
    opts: E2BApiOpts & {
      template?: string;
      metadata?: Record<string, string>;
      envs?: Record<string, string>;
      timeoutMs?: number;
      allowInternetAccess?: boolean;
    },
  ): Promise<E2BSandboxInstance>;
  connect(
    sandboxId: string,
    opts?: E2BApiOpts,
  ): Promise<E2BSandboxInstance>;
  getInfo(sandboxId: string, opts?: E2BApiOpts): Promise<SandboxInfoLike>;
  kill(sandboxId: string, opts?: E2BApiOpts): Promise<boolean>;
  pause(
    sandboxId: string,
    opts?: E2BApiOpts & { keepMemory?: boolean },
  ): Promise<boolean>;
  getMetrics(
    sandboxId: string,
    opts?: E2BApiOpts & { start?: Date; end?: Date },
  ): Promise<SandboxMetricsLike[]>;
}

export interface E2BPortOptions {
  apiKey?: string;
  apiUrl?: string;
  fetchImpl?: FetchLike;
  /** SDK seam for tests; defaults to the real `@e2b/code-interpreter` `Sandbox`. */
  sdk?: E2BSandboxSdk;
}

/** Map a raw vendor `SandboxInfo` into the JSON DTO — `Date`s become ISO strings. */
function toSandboxDTO(info: SandboxInfoLike): SandboxDTO {
  return {
    sandboxId: info.sandboxId,
    templateId: info.templateId,
    status: info.state,
    startedAt: info.startedAt.toISOString(),
    endAt: info.endAt.toISOString(),
    metadata: info.metadata ?? {},
  };
}

/** Map a raw vendor filesystem entry, collapsing unknown types to `"other"`. */
function toFileEntryDTO(entry: EntryInfoLike): FileEntryDTO {
  let type: FileEntryDTO["type"];
  if (entry.symlinkTarget) {
    type = "symlink";
  } else if (entry.type === "file") {
    type = "file";
  } else if (entry.type === "dir") {
    type = "directory";
  } else {
    type = "other";
  }
  return { name: entry.name, path: entry.path, type, size: entry.size ?? 0 };
}

/** Map a raw vendor metrics sample, renaming to explicit-unit byte fields. */
function toMetricDTO(metric: SandboxMetricsLike): SandboxMetricDTO {
  return {
    timestamp: metric.timestamp.toISOString(),
    cpuUsedPct: metric.cpuUsedPct,
    cpuCount: metric.cpuCount,
    memoryUsedBytes: metric.memUsed,
    memoryTotalBytes: metric.memTotal,
    diskUsedBytes: metric.diskUsed,
    diskTotalBytes: metric.diskTotal,
  };
}

/** Normalize a raw vendor log level string to our `LogLevel` union. */
function normalizeLevel(raw: unknown): LogLevel {
  const value = String(raw ?? "").toLowerCase();
  if (value === "debug") return "debug";
  if (value === "warn" || value === "warning") return "warn";
  if (value === "error" || value === "fatal") return "error";
  return "info";
}

/** A thrown value is a command result when it carries the exit code + streams. */
function isCommandResult(value: unknown): value is CommandResultLike {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { exitCode?: unknown }).exitCode === "number" &&
    typeof (value as { stdout?: unknown }).stdout === "string" &&
    typeof (value as { stderr?: unknown }).stderr === "string"
  );
}

/** Extract text + PNG/JPEG images from a raw execution; other formats are dropped here. */
function toRawCodeExecution(execution: ExecutionLike): RawCodeExecution {
  const textResults: string[] = [];
  const artifacts: RawCodeExecution["artifacts"] = [];
  for (const result of execution.results) {
    if (typeof result.text === "string") {
      textResults.push(result.text);
    }
    if (typeof result.png === "string") {
      artifacts.push({
        contentType: "image/png",
        bytes: Buffer.from(result.png, "base64"),
      });
    } else if (typeof result.jpeg === "string") {
      artifacts.push({
        contentType: "image/jpeg",
        bytes: Buffer.from(result.jpeg, "base64"),
      });
    }
  }
  return {
    executionCount: execution.executionCount ?? null,
    textResults,
    artifacts,
    stdout: execution.logs.stdout.join(""),
    stderr: execution.logs.stderr.join(""),
    error: execution.error
      ? {
          name: execution.error.name,
          value: execution.error.value,
          traceback: execution.error.traceback,
        }
      : null,
  };
}

/**
 * Default E2B port. Credentials are read lazily on first use (ADR-0007), never
 * at import — constructing the port never touches `E2B_API_KEY`. Every operation
 * reconnects to the sandbox via the SDK; lifecycle uses SDK statics. Only the
 * sandbox-logs endpoint uses direct `fetch`, because the code-interpreter SDK
 * exposes no stable high-level method for it. The E2B SDK does no automatic
 * API retries, so there is nothing to disable — the wrapped task retry is the
 * only retry layer.
 */
export function e2bPort(options: E2BPortOptions = {}): E2BPort {
  const env = process.env;
  const sdk = options.sdk ?? (Sandbox as unknown as E2BSandboxSdk);
  const doFetch = options.fetchImpl ?? (fetch as unknown as FetchLike);

  const apiKey = (): string => {
    const key = options.apiKey ?? env.E2B_API_KEY;
    if (!key) {
      throw new Error("E2B_API_KEY is required for the e2b.* tasks.");
    }
    return key;
  };

  // The SDK reads `apiUrl` lazily too — omit it unless configured so the SDK
  // falls back to its own default endpoint.
  const configuredApiUrl = (): string | undefined =>
    options.apiUrl ?? env.E2B_API_URL;

  const apiOpts = (): E2BApiOpts => {
    const url = configuredApiUrl();
    return url ? { apiKey: apiKey(), apiUrl: url } : { apiKey: apiKey() };
  };

  return {
    async findSandbox(idempotencyKey) {
      const paginator = sdk.list({
        ...apiOpts(),
        query: {
          metadata: { [IDEMPOTENCY_METADATA_KEY]: idempotencyKey },
          state: ["running", "paused"],
        },
        limit: 2,
      });
      const items = await paginator.nextItems();
      const match = items[0];
      return match ? toSandboxDTO(match) : null;
    },

    async createSandbox(input) {
      // Overwrite any caller attempt to set the reserved key with the real
      // idempotency key — user metadata is otherwise preserved.
      const metadata = {
        ...(input.metadata ?? {}),
        [IDEMPOTENCY_METADATA_KEY]: input.idempotencyKey,
      };
      const created = await sdk.create({
        ...apiOpts(),
        ...(input.template !== undefined ? { template: input.template } : {}),
        metadata,
        ...(input.envs ? { envs: input.envs } : {}),
        ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
        ...(input.allowInternetAccess !== undefined
          ? { allowInternetAccess: input.allowInternetAccess }
          : {}),
      });
      return toSandboxDTO(await sdk.getInfo(created.sandboxId, apiOpts()));
    },

    async getSandbox(sandboxId) {
      return toSandboxDTO(await sdk.getInfo(sandboxId, apiOpts()));
    },

    async pauseSandbox(sandboxId, keepMemory) {
      return sdk.pause(sandboxId, { ...apiOpts(), keepMemory });
    },

    async resumeSandbox(sandboxId) {
      // `connect` resumes a paused sandbox as a side effect; we discard the handle.
      await sdk.connect(sandboxId, apiOpts());
    },

    async killSandbox(sandboxId) {
      return sdk.kill(sandboxId, apiOpts());
    },

    async runCommand(input) {
      const sandbox = await sdk.connect(input.sandboxId, apiOpts());
      try {
        const result = await sandbox.commands.run(input.command, {
          ...(input.cwd !== undefined ? { cwd: input.cwd } : {}),
          ...(input.envs ? { envs: input.envs } : {}),
          ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
        });
        return {
          exitCode: result.exitCode,
          stdout: result.stdout,
          stderr: result.stderr,
        };
      } catch (error) {
        // A non-zero exit throws a result-shaped error; report the exit code
        // instead of failing the task (the command ran exactly once).
        if (isCommandResult(error)) {
          return {
            exitCode: error.exitCode,
            stdout: error.stdout,
            stderr: error.stderr,
          };
        }
        throw error;
      }
    },

    async runCode(input) {
      const sandbox = await sdk.connect(input.sandboxId, apiOpts());
      const execution = await sandbox.runCode(input.code, {
        ...(input.language ? { language: input.language } : {}),
        ...(input.envs ? { envs: input.envs } : {}),
        ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
      });
      return toRawCodeExecution(execution);
    },

    async writeFiles(sandboxId, files) {
      const sandbox = await sdk.connect(sandboxId, apiOpts());
      const decoded = files.map((file) => ({
        path: file.path,
        data:
          file.encoding === "base64"
            ? Buffer.from(file.content, "base64")
            : file.content,
        byteCount:
          file.encoding === "base64"
            ? Buffer.from(file.content, "base64").byteLength
            : Buffer.byteLength(file.content),
      }));
      await sandbox.files.writeFiles(
        decoded.map(({ path, data }) => ({ path, data })),
      );
      return decoded.map(({ path, byteCount }) => ({ path, byteCount }));
    },

    async readFileInfo(sandboxId, path) {
      const sandbox = await sdk.connect(sandboxId, apiOpts());
      const info = await sandbox.files.getInfo(path);
      return { size: info.size };
    },

    async readFile(sandboxId, path, encoding) {
      const sandbox = await sdk.connect(sandboxId, apiOpts());
      if (encoding === "base64") {
        const bytes = (await sandbox.files.read(path, {
          format: "bytes",
        })) as Uint8Array;
        return Buffer.from(bytes).toString("base64");
      }
      return (await sandbox.files.read(path, { format: "text" })) as string;
    },

    async listFiles(sandboxId, path) {
      const sandbox = await sdk.connect(sandboxId, apiOpts());
      const entries = await sandbox.files.list(path);
      return entries.map(toFileEntryDTO);
    },

    async getSandboxLogs(input) {
      const baseUrl = configuredApiUrl() ?? DEFAULT_API_URL;
      const params = new URLSearchParams();
      if (input.cursor !== undefined) params.set("cursor", String(input.cursor));
      if (input.direction !== undefined) params.set("direction", input.direction);
      if (input.level !== undefined) params.set("level", input.level);
      if (input.search !== undefined) params.set("search", input.search);
      if (input.limit !== undefined) params.set("limit", String(input.limit));
      const query = params.toString();
      const response = await doFetch(
        `${baseUrl}/v2/sandboxes/${encodeURIComponent(input.sandboxId)}/logs${
          query ? `?${query}` : ""
        }`,
        { headers: { "X-API-Key": apiKey() } },
      );
      if (!response.ok) {
        throw new Error(`E2B logs request failed (${response.status})`);
      }
      const data = await response.json();
      const rawLogs: unknown[] = Array.isArray(data?.logs) ? data.logs : [];
      const logs = rawLogs.map((raw: any) => ({
        timestamp:
          typeof raw?.timestamp === "string"
            ? raw.timestamp
            : new Date(raw?.timestamp ?? 0).toISOString(),
        level: normalizeLevel(raw?.level),
        message: typeof raw?.message === "string" ? raw.message : String(raw?.message ?? ""),
        logger: typeof raw?.logger === "string" ? raw.logger : null,
      }));
      const cursor = typeof data?.nextCursor === "number" ? data.nextCursor : null;
      return { logs, cursor };
    },

    async getSandboxMetrics(sandboxId, start, end) {
      const opts: E2BApiOpts & { start?: Date; end?: Date } = { ...apiOpts() };
      if (start !== undefined) opts.start = new Date(start);
      if (end !== undefined) opts.end = new Date(end);
      const metrics = await sdk.getMetrics(sandboxId, opts);
      return metrics.map(toMetricDTO);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: E2BDeps = { e2b: e2bPort() };
