# Vendor Expansion Wave 2: Agent Execution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Raise the repository baseline to Node.js 20.18.1, ship the 12-task E2B and Browserbase agent-execution packs, and prove their composition in a hermetic `browser-code-agent` example.

**Architecture:** Each pack exposes JSON-only task DTOs over a lazily constructed vendor port. E2B reconnects to a sandbox for every operation, and Browserbase reconnects to a session through its debug WebSocket URL for each short-lived Playwright operation. Shared bounded-output helpers keep text and binary task results below explicit byte limits. The example uses Browserbase's managed session artifacts and E2B's sandbox filesystem as existing, bounded sinks, so it does not depend on the unbuilt `tasks-storage` pack.

**Tech Stack:** TypeScript with ESM and NodeNext, Node.js 20.18.1 or later, pnpm 10, `@renderinc/sdk` 0.6.0, `@e2b/code-interpreter` 2.6.1, `@browserbasehq/sdk` 2.15.0, `playwright-core` 1.61.1, and Vitest 4.1.0.

## Global constraints

- Keep `@renderinc/sdk` as an exact `0.6.0` peer dependency and dev dependency in task packs. Do not add it as a regular dependency.
- Require Node.js 20.18.1 or later in the root `engines.node` field and contributor documentation.
- Use one namespaced task per file, with the `e2b.*` or `browserbase.*` namespace.
- Export every wrapped task and raw `*Impl`.
- Pass only JSON-serializable DTOs across task boundaries. Never return an E2B `Sandbox`, Browserbase SDK object, Playwright object, `Buffer`, stream, `Blob`, `Date`, or vendor error.
- Construct default vendor clients lazily and read credentials on first use.
- Disable vendor SDK retries. Durable task retry is the only automatic retry layer.
- Retry reads and convergent lifecycle updates after network, rate-limit, and server failures.
- Use zero retries for command execution, code execution, browser actions, context creation, file uploads, and any create without recoverable idempotency.
- Require an idempotency key for E2B sandbox creation and Browserbase session creation.
- Keep all text, logs, screenshots, downloads, and code artifacts under explicit limits. The default total task result target is at most 1 MiB, leaving headroom below the 4 MB workflow argument and result limit.
- Reject oversized binary content before returning it. Truncate bounded text only on a valid UTF-8 boundary and return original byte count, returned byte count, maximum byte count, and truncation state.
- Keep Tier 1 tests hermetic. Keep live tests behind `describe.skipIf(!process.env.RUN_LIVE)`.
- Do not add webhook adapters. E2B lifecycle operations and Browserbase session state use polling and explicit cleanup.
- Use imports at the top of each module. Use an exhaustive `never` check in the Browserbase action switch.
- Do not update `docs/verification-tracker.md` E2E boxes unless a real live run succeeds.

## Dependency and storage decisions

- Use `@e2b/code-interpreter` `^2.6.1`. It exports the code-interpreter `Sandbox` plus the generic E2B lifecycle, command, filesystem, list, and metrics APIs. Its current E2B dependency resolves to an SDK that requires Node.js 20.18.1 or later.
- Use the E2B SDK for lifecycle, command, code, filesystem, and metrics operations. Use a small authenticated `fetch` call only for `GET /v2/sandboxes/{sandboxID}/logs`, because the public SDK does not expose that endpoint as a stable high-level method.
- Use `@browserbasehq/sdk` `^2.15.0` with `maxRetries: 0` and `playwright-core` `^1.61.1`. `playwright-core` does not download a local browser and only connects to Browserbase over CDP.
- The `browser-code-agent` example has no `@render-lab/tasks-storage` dependency. Browserbase already stores session downloads and replay media, while E2B provides a sandbox filesystem. The workflow transfers only bounded JSON: Browserbase returns extracted text and a capped screenshot, E2B receives those through `writeFiles`, and `readFile` returns the capped report before cleanup. This is intentionally ephemeral storage. A future `tasks-storage` pack can persist the report without changing either vendor pack.

## File map

### Repository baseline and shared bounded outputs

- Create `docs/adr/0019-node-20-18-1-baseline.md`.
- Create `docs/adr/0020-bounded-task-artifact-handoff.md`.
- Create `.node-version`.
- Create `packages/tasks-core/src/bounded.ts`.
- Create `packages/tasks-core/test/bounded.test.ts`.
- Modify `package.json`.
- Modify `pnpm-lock.yaml`.
- Modify `README.md`.
- Modify `AGENTS.md`.
- Modify `docs/adr/README.md`.
- Modify `packages/tasks-core/src/index.ts`.

### E2B pack

- Create `packages/tasks-e2b/package.json`.
- Create `packages/tasks-e2b/tsconfig.json`.
- Create `packages/tasks-e2b/README.md`.
- Create `packages/tasks-e2b/src/types.ts`.
- Create `packages/tasks-e2b/src/client.ts`.
- Create `packages/tasks-e2b/src/retry.ts`.
- Create `packages/tasks-e2b/src/index.ts`.
- Create `packages/tasks-e2b/src/createSandbox.ts`.
- Create `packages/tasks-e2b/src/getSandbox.ts`.
- Create `packages/tasks-e2b/src/pauseSandbox.ts`.
- Create `packages/tasks-e2b/src/resumeSandbox.ts`.
- Create `packages/tasks-e2b/src/killSandbox.ts`.
- Create `packages/tasks-e2b/src/runCommand.ts`.
- Create `packages/tasks-e2b/src/runCode.ts`.
- Create `packages/tasks-e2b/src/writeFiles.ts`.
- Create `packages/tasks-e2b/src/readFile.ts`.
- Create `packages/tasks-e2b/src/listFiles.ts`.
- Create `packages/tasks-e2b/src/getSandboxLogs.ts`.
- Create `packages/tasks-e2b/src/getSandboxMetrics.ts`.
- Create `packages/tasks-e2b/test/tasks.test.ts`.
- Create `packages/tasks-e2b/test/client.test.ts`.
- Create `packages/tasks-e2b/test/tasks.live.test.ts`.

### Browserbase pack

- Create `packages/tasks-browserbase/package.json`.
- Create `packages/tasks-browserbase/tsconfig.json`.
- Create `packages/tasks-browserbase/README.md`.
- Create `packages/tasks-browserbase/src/types.ts`.
- Create `packages/tasks-browserbase/src/client.ts`.
- Create `packages/tasks-browserbase/src/retry.ts`.
- Create `packages/tasks-browserbase/src/index.ts`.
- Create `packages/tasks-browserbase/src/createContext.ts`.
- Create `packages/tasks-browserbase/src/deleteContext.ts`.
- Create `packages/tasks-browserbase/src/createSession.ts`.
- Create `packages/tasks-browserbase/src/getSession.ts`.
- Create `packages/tasks-browserbase/src/closeSession.ts`.
- Create `packages/tasks-browserbase/src/runActions.ts`.
- Create `packages/tasks-browserbase/src/captureScreenshot.ts`.
- Create `packages/tasks-browserbase/src/uploadFiles.ts`.
- Create `packages/tasks-browserbase/src/listDownloads.ts`.
- Create `packages/tasks-browserbase/src/getDownload.ts`.
- Create `packages/tasks-browserbase/src/getSessionLogs.ts`.
- Create `packages/tasks-browserbase/src/getSessionReplay.ts`.
- Create `packages/tasks-browserbase/test/tasks.test.ts`.
- Create `packages/tasks-browserbase/test/client.test.ts`.
- Create `packages/tasks-browserbase/test/tasks.live.test.ts`.

### Composition example

- Create `examples/browser-code-agent/package.json`.
- Create `examples/browser-code-agent/tsconfig.json`.
- Create `examples/browser-code-agent/README.md`.
- Create `examples/browser-code-agent/.env.example`.
- Create `examples/browser-code-agent/src/config.ts`.
- Create `examples/browser-code-agent/src/pipeline.ts`.
- Create `examples/browser-code-agent/src/main.ts`.
- Create `examples/browser-code-agent/src/cron-trigger.ts`.
- Create `examples/browser-code-agent/test/browser-code-agent.test.ts`.
- Create `examples/browser-code-agent/test/browser-code-agent.live.test.ts`.

---

### Task 1: Record and apply the Node.js and root toolchain baseline

**Files:**

- Create: `docs/adr/0019-node-20-18-1-baseline.md`
- Create: `.node-version`
- Modify: `package.json:7-9`
- Modify: `README.md:52-58`
- Modify: `AGENTS.md:40-49`
- Modify: `docs/adr/README.md:11-31`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: The approved Node.js baseline in `docs/superpowers/specs/2026-07-13-vendor-expansion-design.md`.
- Produces: `engines.node: ">=20.18.1"`, a repository-local `20.18.1`
  runtime pin, and root development dependencies on TypeScript 7.0.2 and
  Node.js types 26.1.1.

- [ ] **Step 1: Write the ADR before changing the baseline**

Create `docs/adr/0019-node-20-18-1-baseline.md` with this decision:

```markdown
# ADR-0019: Require Node.js 20.18.1 or later

- **Status:** Accepted
- **Date:** 2026-07-13
- **Deciders:** Raph

## Context

The Wave 2 E2B pack uses the current E2B JavaScript SDK. Its dependency graph requires
Node.js 20.18.1 or later. The repository currently declares Node.js 18 or later.
Pinning an obsolete E2B release or rebuilding its protocols would increase maintenance
cost and leave the agent-execution pack on an unsupported path.

## Decision

Require Node.js 20.18.1 or later for development, builds, tests, and workflow runtime.
Declare the minimum in the root package:

```json
{ "engines": { "node": ">=20.18.1" } }
```

Keep `.node-version` at `20.18.1` so contributors can reproduce the minimum supported
environment. Dependencies can still be tested on newer supported Node.js releases.

## Consequences

- Contributors and deployed workflow services must use Node.js 20.18.1 or later.
- Current E2B packages can be used without protocol forks or obsolete pins.
- CI must test at least the minimum version before the repository raises it again.
- Packages remain aligned on one repository-wide runtime baseline.

## References

- `docs/superpowers/specs/2026-07-13-vendor-expansion-design.md`
- `package.json`
- `.node-version`
- `packages/tasks-e2b/package.json`
```

- [ ] **Step 2: Update the repository declarations**

Set:

```json
{
  "engines": {
    "node": ">=20.18.1"
  },
  "devDependencies": {
    "@types/node": "^26.1.1",
    "typescript": "^7.0.2"
  }
}
```

Merge these fields into the existing root manifest without removing other
dependencies. Write `20.18.1` plus a newline to `.node-version`. Change the
quickstart comments in `README.md` and `AGENTS.md` to “Node.js 20.18.1 or later
and pnpm 10.” Add ADR-0019 to `docs/adr/README.md`. Do not rewrite historical
statements in accepted ADRs.

- [ ] **Step 3: Verify the active runtime and engine declaration**

Run:

```bash
node --version
node -e 'const e=require("./package.json").engines.node;if(e!==">=20.18.1")process.exit(1)'
node -e 'const d=require("./package.json").devDependencies;if(d.typescript!=="^7.0.2"||d["@types/node"]!=="^26.1.1")process.exit(1)'
```

Expected: The first command prints `v20.18.1` or a newer version. The other
commands exit with status 0 and no output.

- [ ] **Step 4: Reconcile the lockfile**

Run:

```bash
pnpm install
```

Expected: pnpm completes without an unsupported-engine warning and updates only dependency resolution metadata required by the changed workspace.

- [ ] **Step 5: Review gate**

Review the ADR, root engine, root TypeScript and Node.js type dependencies,
`.node-version`, README, AGENTS.md, and ADR index together. Reject this task if
any contributor-facing location still presents Node.js 18 as the current
baseline or the root toolchain remains on TypeScript 6.

- [ ] **Step 6: Commit**

```bash
git add .node-version package.json pnpm-lock.yaml README.md AGENTS.md docs/adr/README.md docs/adr/0019-node-20-18-1-baseline.md
git commit -m "chore: raise Node.js baseline for agent execution"
```

---

### Task 2: Add the shared bounded-output contract

**Files:**

- Create: `docs/adr/0020-bounded-task-artifact-handoff.md`
- Create: `packages/tasks-core/src/bounded.ts`
- Create: `packages/tasks-core/test/bounded.test.ts`
- Modify: `packages/tasks-core/src/index.ts`
- Modify: `docs/adr/README.md`

**Interfaces:**

- Consumes: UTF-8 strings, byte arrays, and caller-provided maximum byte counts.
- Produces:

```ts
export interface BoundedText {
  text: string;
  byteCount: number;
  returnedBytes: number;
  maxBytes: number;
  truncated: boolean;
}

export interface BoundedBinary {
  base64: string;
  contentType: string;
  byteCount: number;
  maxBytes: number;
  truncated: false;
}

export interface BoundedCollection {
  returned: number;
  available: number | null;
  limit: number;
  truncated: boolean;
}

export function boundedText(value: string, maxBytes: number): BoundedText;
export function boundedBinary(
  value: Uint8Array,
  contentType: string,
  maxBytes: number,
): BoundedBinary;
export function assertByteLimit(name: string, value: Uint8Array, maxBytes: number): void;
export function validateByteLimit(maxBytes: number, ceiling: number): number;
```

- [ ] **Step 1: Write failing helper tests**

Create `packages/tasks-core/test/bounded.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { boundedBinary, boundedText, validateByteLimit } from "../src/bounded.js";

describe("bounded outputs", () => {
  it("truncates text on a UTF-8 boundary", () => {
    const result = boundedText("a😀b", 5);
    expect(result).toEqual({
      text: "a😀",
      byteCount: 6,
      returnedBytes: 5,
      maxBytes: 5,
      truncated: true,
    });
  });

  it("rejects oversized binary output with corrective guidance", () => {
    expect(() =>
      boundedBinary(new Uint8Array(9), "image/png", 8),
    ).toThrow(/9 bytes.*maxBytes.*8/);
  });

  it("rejects invalid or excessive limits", () => {
    expect(() => validateByteLimit(0, 1024)).toThrow(/between 1 and 1024/);
    expect(() => validateByteLimit(2048, 1024)).toThrow(/between 1 and 1024/);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run:

```bash
pnpm -C packages/tasks-core test -- bounded.test.ts
```

Expected: FAIL because `../src/bounded.js` does not exist.

- [ ] **Step 3: Implement the bounded helpers**

Use `Buffer.byteLength` for source byte counts. For text truncation, shorten by Unicode code point until the UTF-8 byte length is within `maxBytes`. Binary output must be all-or-nothing because returning a partial screenshot or download is misleading.

```ts
export function boundedText(value: string, maxBytes: number): BoundedText {
  validateByteLimit(maxBytes, MAX_TEXT_BYTES);
  const byteCount = Buffer.byteLength(value);
  let text = value;
  while (Buffer.byteLength(text) > maxBytes) {
    text = Array.from(text).slice(0, -1).join("");
  }
  return {
    text,
    byteCount,
    returnedBytes: Buffer.byteLength(text),
    maxBytes,
    truncated: byteCount > maxBytes,
  };
}

export function boundedBinary(
  value: Uint8Array,
  contentType: string,
  maxBytes: number,
): BoundedBinary {
  validateByteLimit(maxBytes, MAX_BINARY_BYTES);
  assertByteLimit("Binary output", value, maxBytes);
  return {
    base64: Buffer.from(value).toString("base64"),
    contentType,
    byteCount: value.byteLength,
    maxBytes,
    truncated: false,
  };
}
```

Use `MAX_TEXT_BYTES = 1_048_576` and `MAX_BINARY_BYTES = 2_097_152`. Generic
error messages tell callers to lower the query scope or request fewer records.
Pack-specific errors can additionally recommend the sandbox filesystem,
Browserbase-managed artifacts, or another vendor-supported external location.
Signed PUT guidance belongs to the Wave 4 media contract.

- [ ] **Step 4: Export the helpers and record the decision**

Export all four interfaces and four functions from
`packages/tasks-core/src/index.ts`. Create ADR-0020 with this rule: generic task
artifacts use all-or-nothing bounded base64 for binary output, bounded UTF-8
text with truncation metadata, and explicit collection limits. Media-specific
URL sources and signed PUT destinations remain outside `tasks-core` and land in
ADR-0021. Add ADR-0020 to `docs/adr/README.md`.

- [ ] **Step 5: Run focused verification**

Run:

```bash
pnpm -C packages/tasks-core test -- bounded.test.ts
pnpm -C packages/tasks-core build
pnpm -C packages/tasks-core typecheck
```

Expected: The bounded tests pass, then build and typecheck exit with status 0.

- [ ] **Step 6: Commit**

```bash
git add docs/adr/0020-bounded-task-artifact-handoff.md docs/adr/README.md packages/tasks-core/src/bounded.ts packages/tasks-core/src/index.ts packages/tasks-core/test/bounded.test.ts
git commit -m "feat: define bounded task artifact outputs"
```

---

### Task 3: Scaffold `tasks-e2b` and define its JSON contract

**Files:**

- Create: `packages/tasks-e2b/package.json`
- Create: `packages/tasks-e2b/tsconfig.json`
- Create: `packages/tasks-e2b/src/types.ts`
- Create: `packages/tasks-e2b/src/client.ts`
- Create: `packages/tasks-e2b/src/retry.ts`
- Create: `packages/tasks-e2b/src/index.ts`
- Create: `packages/tasks-e2b/test/client.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: `E2B_API_KEY`, optional `E2B_API_URL`, and the shared bounded-output contract.
- Produces:

```ts
export type SandboxStatus = "running" | "paused";
export type CodeLanguage =
  | "python"
  | "javascript"
  | "typescript"
  | "r"
  | "java"
  | "bash";
export type LogLevel = "debug" | "info" | "warn" | "error";

export interface SandboxDTO {
  sandboxId: string;
  templateId: string;
  status: SandboxStatus;
  startedAt: string;
  endAt: string;
  metadata: Record<string, string>;
}

export interface CreateSandboxInput {
  idempotencyKey: string;
  template?: string;
  timeoutMs?: number;
  metadata?: Record<string, string>;
  envs?: Record<string, string>;
  allowInternetAccess?: boolean;
}
export interface CreateSandboxResult extends SandboxDTO {
  created: boolean;
}
export interface SandboxIdInput { sandboxId: string; }
export interface PauseSandboxInput extends SandboxIdInput { keepMemory?: boolean; }
export interface SandboxLifecycleResult {
  sandboxId: string;
  status: SandboxStatus | "killed";
  changed: boolean;
}

export interface RunCommandInput extends SandboxIdInput {
  command: string;
  cwd?: string;
  envs?: Record<string, string>;
  timeoutMs?: number;
  maxOutputBytes?: number;
}
export interface RunCommandResult {
  sandboxId: string;
  exitCode: number;
  stdout: BoundedText;
  stderr: BoundedText;
}

export interface RunCodeInput extends SandboxIdInput {
  code: string;
  language?: CodeLanguage;
  envs?: Record<string, string>;
  timeoutMs?: number;
  maxOutputBytes?: number;
  maxResultBytes?: number;
  maxArtifactBytes?: number;
}
export interface CodeErrorDTO {
  name: string;
  value: string;
  traceback: BoundedText;
}
export interface CodeArtifactDTO {
  index: number;
  content: BoundedBinary;
}
export interface RunCodeResult {
  sandboxId: string;
  executionCount: number | null;
  textResults: BoundedText[];
  artifacts: CodeArtifactDTO[];
  stdout: BoundedText;
  stderr: BoundedText;
  error: CodeErrorDTO | null;
}

export interface WriteFileInput {
  path: string;
  encoding: "utf8" | "base64";
  content: string;
}
export interface WriteFilesInput extends SandboxIdInput {
  files: WriteFileInput[];
  maxTotalBytes?: number;
}
export interface WriteFilesResult {
  sandboxId: string;
  files: Array<{ path: string; byteCount: number }>;
}
export interface ReadFileInput extends SandboxIdInput {
  path: string;
  encoding?: "utf8" | "base64";
  maxBytes?: number;
}
export interface ReadFileResult {
  sandboxId: string;
  path: string;
  encoding: "utf8" | "base64";
  content: string;
  byteCount: number;
  returnedBytes: number;
  maxBytes: number;
  truncated: false;
}
export interface ListFilesInput extends SandboxIdInput {
  path: string;
  limit?: number;
}
export interface FileEntryDTO {
  name: string;
  path: string;
  type: "file" | "directory" | "symlink" | "other";
  size: number;
}
export interface ListFilesResult {
  sandboxId: string;
  entries: FileEntryDTO[];
  page: BoundedCollection;
}

export interface GetSandboxLogsInput extends SandboxIdInput {
  cursor?: number;
  direction?: "forward" | "backward";
  level?: LogLevel;
  search?: string;
  limit?: number;
  maxBytes?: number;
}
export interface SandboxLogDTO {
  timestamp: string;
  level: LogLevel;
  message: BoundedText;
  logger: string | null;
}
export interface GetSandboxLogsResult {
  sandboxId: string;
  logs: SandboxLogDTO[];
  cursor: number | null;
  page: BoundedCollection;
}
export interface GetSandboxMetricsInput extends SandboxIdInput {
  start?: string;
  end?: string;
  limit?: number;
}
export interface SandboxMetricDTO {
  timestamp: string;
  cpuUsedPct: number;
  cpuCount: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
}
export interface GetSandboxMetricsResult {
  sandboxId: string;
  metrics: SandboxMetricDTO[];
  page: BoundedCollection;
}

export interface RawCodeExecution {
  executionCount: number | null;
  textResults: string[];
  artifacts: Array<{
    contentType: "image/png" | "image/jpeg";
    bytes: Uint8Array;
  }>;
  stdout: string;
  stderr: string;
  error: {
    name: string;
    value: string;
    traceback: string;
  } | null;
}
```

The port must be:

```ts
export const IDEMPOTENCY_METADATA_KEY = "_render_tasks_idempotency_key";

export interface E2BPort {
  findSandbox(idempotencyKey: string): Promise<SandboxDTO | null>;
  createSandbox(input: CreateSandboxInput): Promise<SandboxDTO>;
  getSandbox(sandboxId: string): Promise<SandboxDTO>;
  pauseSandbox(sandboxId: string, keepMemory: boolean): Promise<boolean>;
  resumeSandbox(sandboxId: string): Promise<void>;
  killSandbox(sandboxId: string): Promise<boolean>;
  runCommand(input: RunCommandInput): Promise<{
    exitCode: number; stdout: string; stderr: string;
  }>;
  runCode(input: RunCodeInput): Promise<RawCodeExecution>;
  writeFiles(sandboxId: string, files: WriteFileInput[]): Promise<Array<{
    path: string; byteCount: number;
  }>>;
  readFileInfo(sandboxId: string, path: string): Promise<{ size: number }>;
  readFile(
    sandboxId: string,
    path: string,
    encoding: "utf8" | "base64",
  ): Promise<string>;
  listFiles(sandboxId: string, path: string): Promise<FileEntryDTO[]>;
  getSandboxLogs(input: GetSandboxLogsInput): Promise<{
    logs: Array<{ timestamp: string; level: LogLevel; message: string; logger: string | null }>;
    cursor: number | null;
  }>;
  getSandboxMetrics(
    sandboxId: string,
    start?: string,
    end?: string,
  ): Promise<SandboxMetricDTO[]>;
}
export interface E2BDeps { e2b: E2BPort; }
export function e2bPort(
  options?: { apiKey?: string; apiUrl?: string; fetchImpl?: FetchLike },
): E2BPort;
export const defaultDeps: E2BDeps;
```

- [ ] **Step 1: Create the package manifests**

Use this dependency shape:

```json
{
  "name": "@render-lab/tasks-e2b",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "peerDependencies": { "@renderinc/sdk": "0.6.0" },
  "dependencies": {
    "@e2b/code-interpreter": "^2.6.1",
    "@render-lab/tasks-core": "workspace:*"
  },
  "devDependencies": {
    "@renderinc/sdk": "0.6.0",
    "@types/node": "^26.1.1",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

Use the standard package `tsconfig.json` that extends `../../tsconfig.base.json`, emits to `dist`, sets `rootDir` to `src`, and includes only `src`.

- [ ] **Step 2: Write failing client tests**

Test that `findSandbox` filters with `{ query: { metadata: { [IDEMPOTENCY_METADATA_KEY]: key }, state: ["running", "paused"] }, limit: 2 }`, maps `Date` fields to ISO strings, and returns `null` for no match. Test that `createSandbox` merges caller metadata but overwrites any caller attempt to set the reserved key.

- [ ] **Step 3: Run the tests to verify they fail**

Run:

```bash
pnpm install
pnpm -C packages/tasks-e2b test -- client.test.ts
```

Expected: Installation succeeds. The focused test fails because `client.ts` is not implemented.

- [ ] **Step 4: Implement the lazy hybrid port**

Import `Sandbox` from `@e2b/code-interpreter` at module scope. Do not construct or connect a sandbox at import time. Pass `apiKey`, `apiUrl`, and `requestTimeoutMs` to SDK operations. Use `Sandbox.list()` for idempotency lookup and `Sandbox.connect(sandboxId)` inside every operation that needs an instance.

Use direct `fetch` only for sandbox logs:

```ts
const response = await fetchImpl(
  `${apiUrl}/v2/sandboxes/${encodeURIComponent(input.sandboxId)}/logs?${query}`,
  { headers: { "X-API-Key": apiKey() } },
);
if (!response.ok) {
  throw new Error(`E2B logs request failed (${response.status})`);
}
```

Do not add an HTTP retry library. The wrapped task retry handles transient failures.

- [ ] **Step 5: Define retry constants**

```ts
export const E2B_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const E2B_LIFECYCLE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const E2B_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
};
```

Creation uses `E2B_LIFECYCLE_RETRY` because the reserved metadata key makes retries find-or-create. Pause, resume, and kill are convergent. Command, code, and file writes use `E2B_NO_RETRY`. Reads, listings, logs, and metrics use `E2B_READ_RETRY`.

- [ ] **Step 6: Export the contract**

Export types, port, deps, constants, and later task symbols from `src/index.ts`. The package root is the only export. Do not create `src/webhooks/`.

- [ ] **Step 7: Verify the scaffold**

Run:

```bash
pnpm -C packages/tasks-e2b typecheck
```

Expected: PASS with no TypeScript errors.

- [ ] **Step 8: Commit**

```bash
git add packages/tasks-e2b pnpm-lock.yaml
git commit -m "feat: define E2B task pack contract"
```

---

### Task 4: Implement E2B lifecycle tasks test-first

**Files:**

- Create: `packages/tasks-e2b/src/createSandbox.ts`
- Create: `packages/tasks-e2b/src/getSandbox.ts`
- Create: `packages/tasks-e2b/src/pauseSandbox.ts`
- Create: `packages/tasks-e2b/src/resumeSandbox.ts`
- Create: `packages/tasks-e2b/src/killSandbox.ts`
- Modify: `packages/tasks-e2b/src/index.ts`
- Create or modify: `packages/tasks-e2b/test/tasks.test.ts`

**Interfaces:**

- Consumes: `E2BDeps`, `CreateSandboxInput`, `SandboxIdInput`, and `PauseSandboxInput`.
- Produces: `e2b.createSandbox`, `e2b.getSandbox`, `e2b.pauseSandbox`, `e2b.resumeSandbox`, and `e2b.killSandbox`.

- [ ] **Step 1: Write failing lifecycle tests**

Add tests that prove:

- `createSandboxImpl` rejects a blank `idempotencyKey`.
- `createSandboxImpl` returns the existing sandbox with `created: false` and does not call create.
- `createSandboxImpl` creates with the reserved metadata key and returns `created: true`.
- `getSandboxImpl` returns the mapped JSON DTO.
- `pauseSandboxImpl` normalizes an already-paused response to `{ status: "paused", changed: false }`.
- `resumeSandboxImpl` reconnects and returns `{ status: "running", changed: true }`.
- `killSandboxImpl` normalizes not-found or already-killed to `{ status: "killed", changed: false }`.

Use this core test:

```ts
it("finds an existing sandbox by idempotency key", async () => {
  const existing = sandbox({ sandboxId: "sbx_1", status: "paused" });
  const findSandbox = vi.fn(async () => existing);
  const createSandbox = vi.fn();
  const result = await createSandboxImpl(
    { idempotencyKey: "job-42", template: "code-interpreter-v1" },
    fakeDeps({ findSandbox, createSandbox }),
  );
  expect(createSandbox).not.toHaveBeenCalled();
  expect(result).toEqual({ ...existing, created: false });
});
```

- [ ] **Step 2: Run the lifecycle tests to verify they fail**

Run:

```bash
pnpm -C packages/tasks-e2b test -- tasks.test.ts
```

Expected: FAIL because the lifecycle task modules do not exist.

- [ ] **Step 3: Implement minimal lifecycle tasks**

Use the same shape in each file:

```ts
export async function getSandboxImpl(
  input: SandboxIdInput,
  deps: E2BDeps = defaultDeps,
): Promise<SandboxDTO> {
  return deps.e2b.getSandbox(input.sandboxId);
}

export const getSandbox = task(
  { name: "e2b.getSandbox", retry: E2B_READ_RETRY },
  getSandboxImpl,
);
```

For creation, call `findSandbox` before `createSandbox`. If an existing sandbox is found, return it regardless of running or paused state. Never create a second sandbox for the same key. Pause, resume, and kill must treat already-terminal vendor responses as success.

- [ ] **Step 4: Run lifecycle tests**

Run:

```bash
pnpm -C packages/tasks-e2b test -- tasks.test.ts
```

Expected: All lifecycle tests pass.

- [ ] **Step 5: Review gate**

Review all five files together. Confirm only sandbox IDs and plain DTOs cross boundaries, creation is find-or-create by `_render_tasks_idempotency_key`, and no lifecycle task can duplicate a sandbox after a lost response.

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-e2b/src packages/tasks-e2b/test/tasks.test.ts
git commit -m "feat: add idempotent E2B sandbox lifecycle"
```

---

### Task 5: Implement E2B execution and filesystem tasks test-first

**Files:**

- Create: `packages/tasks-e2b/src/runCommand.ts`
- Create: `packages/tasks-e2b/src/runCode.ts`
- Create: `packages/tasks-e2b/src/writeFiles.ts`
- Create: `packages/tasks-e2b/src/readFile.ts`
- Create: `packages/tasks-e2b/src/listFiles.ts`
- Modify: `packages/tasks-e2b/src/index.ts`
- Modify: `packages/tasks-e2b/test/tasks.test.ts`

**Interfaces:**

- Consumes: The execution and filesystem DTOs from Task 3.
- Produces: `e2b.runCommand`, `e2b.runCode`, `e2b.writeFiles`, `e2b.readFile`, and `e2b.listFiles`.

- [ ] **Step 1: Write failing execution tests**

Cover these cases:

- `runCommandImpl` delegates once, truncates stdout and stderr independently to `maxOutputBytes`, and returns the exit code.
- `runCodeImpl` maps text results, PNG and JPEG artifacts, stdout, stderr, execution count, and execution error to JSON.
- `runCodeImpl` rejects an artifact larger than `maxArtifactBytes` with guidance to write it to sandbox storage and return a path.
- `writeFilesImpl` decodes base64, validates a 1 MiB default aggregate limit, and rejects duplicate paths.
- `readFileImpl` calls `readFileInfo` first and rejects a file above `maxBytes` before reading it.
- `listFilesImpl` defaults to 100 entries, caps at 1,000, and sets collection truncation metadata.

Representative assertions:

```ts
it("checks file size before reading", async () => {
  const readFile = vi.fn();
  await expect(
    readFileImpl(
      { sandboxId: "sbx_1", path: "/tmp/large.bin", maxBytes: 8 },
      fakeDeps({
        readFileInfo: async () => ({ size: 9 }),
        readFile,
      }),
    ),
  ).rejects.toThrow(/9 bytes.*maxBytes.*8/);
  expect(readFile).not.toHaveBeenCalled();
});

it("does not hide a repeated command behind retries", () => {
  expect(E2B_NO_RETRY.maxRetries).toBe(0);
});
```

- [ ] **Step 2: Run execution tests to verify they fail**

Run:

```bash
pnpm -C packages/tasks-e2b test -- tasks.test.ts
```

Expected: FAIL because the five task modules are missing.

- [ ] **Step 3: Implement command and code execution**

Use default limits:

- `maxOutputBytes`: 65,536 bytes per stdout or stderr stream.
- `maxResultBytes`: 262,144 bytes across textual code results.
- `maxArtifactBytes`: 524,288 bytes per image artifact.
- `timeoutMs`: 60,000 milliseconds.

Map only result text and PNG or JPEG artifacts. If a vendor result contains PDF, SVG, HTML, or another rich representation without a text representation, reject it with guidance to write it to a sandbox file and retrieve it through `readFile` or an external signed destination. Wrap both tasks with `E2B_NO_RETRY`.

- [ ] **Step 4: Implement filesystem operations**

For `writeFiles`, accept one to 100 files, decode base64 with strict round-trip validation, and reject an aggregate decoded size above `maxTotalBytes`. Default `maxTotalBytes` to 1,048,576 bytes and cap it at 2,097,152 bytes.

For `readFile`, default `encoding` to `utf8` and `maxBytes` to 262,144. Read metadata first. Return `truncated: false` because oversized files fail rather than silently returning an invalid partial file.

For `listFiles`, return at most `limit` mapped entries. Use `type: "other"` for unknown vendor entry types.

- [ ] **Step 5: Run execution tests**

Run:

```bash
pnpm -C packages/tasks-e2b test -- tasks.test.ts
pnpm -C packages/tasks-e2b typecheck
```

Expected: All task tests pass and TypeScript reports no errors.

- [ ] **Step 6: Review gate**

Review all five task wrappers and port mappings. Confirm `runCommand`, `runCode`, and `writeFiles` use zero retries. Confirm outputs cannot contain a `Buffer`, vendor result, or unbounded string.

- [ ] **Step 7: Commit**

```bash
git add packages/tasks-e2b/src packages/tasks-e2b/test/tasks.test.ts
git commit -m "feat: add bounded E2B execution tasks"
```

---

### Task 6: Finish E2B observability, docs, and package review

**Files:**

- Create: `packages/tasks-e2b/src/getSandboxLogs.ts`
- Create: `packages/tasks-e2b/src/getSandboxMetrics.ts`
- Create: `packages/tasks-e2b/README.md`
- Create: `packages/tasks-e2b/test/tasks.live.test.ts`
- Modify: `packages/tasks-e2b/src/index.ts`
- Modify: `packages/tasks-e2b/test/tasks.test.ts`

**Interfaces:**

- Consumes: `GetSandboxLogsInput` and `GetSandboxMetricsInput`.
- Produces: `e2b.getSandboxLogs` and `e2b.getSandboxMetrics`, completing the 12-task pack.

- [ ] **Step 1: Write failing observability tests**

Test that logs default to 100 entries, cap `limit` at 1,000, cap total message output at 262,144 bytes, and expose the next cursor. Test that metrics convert all dates to ISO strings, default to 100 points, cap at 1,000, and set truncation metadata.

- [ ] **Step 2: Run observability tests to verify they fail**

Run:

```bash
pnpm -C packages/tasks-e2b test -- tasks.test.ts
```

Expected: FAIL because observability task files do not exist.

- [ ] **Step 3: Implement observability tasks**

Wrap both in `E2B_READ_RETRY`. `getSandboxLogsImpl` must apply a per-message share of the caller's `maxBytes` and stop adding records when the aggregate returned bytes reaches the limit. `getSandboxMetricsImpl` sorts by timestamp ascending before slicing to the caller's limit.

- [ ] **Step 4: Add the opt-in live test**

Create one `RUN_LIVE`-guarded test that:

1. Creates a sandbox with a unique idempotency key.
2. Writes and reads a small UTF-8 file.
3. Runs `printf wave-2`.
4. Reads metrics and logs.
5. Kills the sandbox in `finally`.

Do not mark E2E verification until a contributor runs this test with a real `E2B_API_KEY`.

- [ ] **Step 5: Write the package README**

Document:

- All 12 tasks, their retry class, and their default output limits.
- `E2B_API_KEY` as required and `E2B_API_URL` as optional.
- Lazy credential loading.
- The reserved `_render_tasks_idempotency_key` metadata key.
- Reconnect-per-operation behavior and ID-only task boundaries.
- Ephemeral filesystem behavior and explicit cleanup.
- The lack of webhooks in the first version.
- Oversize guidance: narrow the request, write to the sandbox filesystem, or use an external signed destination.
- Tier 1 and live-test commands.

- [ ] **Step 6: Run the package-level gate**

Run:

```bash
pnpm -C packages/tasks-e2b build
pnpm -C packages/tasks-e2b test
pnpm -C packages/tasks-e2b typecheck
```

Expected: Build and typecheck pass. Tier 1 tests pass. The live suite is reported as skipped when `RUN_LIVE` is unset.

- [ ] **Step 7: Package review gate**

Reject the package unless:

- `src/index.ts` exports exactly all 12 wrapped tasks and 12 raw implementations.
- Every task name starts with `e2b.` and matches the approved surface.
- No default client is constructed and no credential is read at import time.
- No task output can exceed its explicit limit.
- No webhook export exists.
- The README matches code defaults.

- [ ] **Step 8: Commit**

```bash
git add packages/tasks-e2b
git commit -m "feat: complete E2B agent execution pack"
```

---

### Task 7: Scaffold `tasks-browserbase` and define its JSON contract

**Files:**

- Create: `packages/tasks-browserbase/package.json`
- Create: `packages/tasks-browserbase/tsconfig.json`
- Create: `packages/tasks-browserbase/src/types.ts`
- Create: `packages/tasks-browserbase/src/client.ts`
- Create: `packages/tasks-browserbase/src/retry.ts`
- Create: `packages/tasks-browserbase/src/index.ts`
- Create: `packages/tasks-browserbase/test/client.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes: `BROWSERBASE_API_KEY`, optional `BROWSERBASE_PROJECT_ID`, and the shared bounded-output contract.
- Produces:

```ts
export type SessionStatus =
  | "PENDING"
  | "RUNNING"
  | "ERROR"
  | "TIMED_OUT"
  | "COMPLETED";
export type BrowserbaseRegion =
  | "us-west-2"
  | "us-east-1"
  | "eu-central-1"
  | "ap-southeast-1";

export interface ContextDTO {
  contextId: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
}
export interface CreateContextInput { projectId?: string; }
export interface CreateContextResult { contextId: string; }
export interface DeleteContextInput { contextId: string; }
export interface DeleteContextResult { contextId: string; deleted: boolean; }

export interface SessionDTO {
  sessionId: string;
  projectId: string;
  status: SessionStatus;
  contextId: string | null;
  region: BrowserbaseRegion;
  keepAlive: boolean;
  createdAt: string;
  updatedAt: string;
  startedAt: string;
  expiresAt: string;
}
export interface CreateSessionInput {
  idempotencyKey: string;
  projectId?: string;
  contextId?: string;
  persistContext?: boolean;
  region?: BrowserbaseRegion;
  keepAlive?: boolean;
  timeoutSeconds?: number;
  proxies?: boolean;
  blockAds?: boolean;
  solveCaptchas?: boolean;
  recordSession?: boolean;
  logSession?: boolean;
  viewport?: { width: number; height: number };
  allowedDomains?: string[];
  userMetadata?: Record<string, string>;
}
export interface CreateSessionResult extends SessionDTO { created: boolean; }
export interface SessionIdInput { sessionId: string; }
export interface CloseSessionResult {
  sessionId: string;
  status: SessionStatus;
  changed: boolean;
}

export type BrowserAction =
  | { type: "goto"; url: string; waitUntil?: "load" | "domcontentloaded" | "networkidle" }
  | { type: "click"; selector: string }
  | { type: "fill"; selector: string; value: string }
  | { type: "press"; selector?: string; key: string }
  | { type: "select"; selector: string; value: string }
  | { type: "waitForSelector"; selector: string; state?: "attached" | "detached" | "visible" | "hidden" }
  | { type: "extractText"; selector: string; maxBytes?: number };
export interface RunActionsInput extends SessionIdInput {
  actions: BrowserAction[];
  actionTimeoutMs?: number;
}
export interface ActionResultDTO {
  index: number;
  type: BrowserAction["type"];
  url: string;
  title: string;
  text: BoundedText | null;
}
export interface RunActionsResult {
  sessionId: string;
  actions: ActionResultDTO[];
}

export interface CaptureScreenshotInput extends SessionIdInput {
  fullPage?: boolean;
  format?: "png" | "jpeg";
  quality?: number;
  maxBytes?: number;
}
export interface CaptureScreenshotResult {
  sessionId: string;
  screenshot: BoundedBinary;
}
export interface UploadFileInput {
  name: string;
  contentType: string;
  base64: string;
}
export interface UploadFilesInput extends SessionIdInput {
  files: UploadFileInput[];
  maxTotalBytes?: number;
}
export interface UploadFilesResult {
  sessionId: string;
  files: Array<{ name: string; contentType: string; byteCount: number }>;
}

export interface DownloadDTO {
  downloadId: string;
  sessionId: string;
  filename: string;
  contentType: string;
  byteCount: number;
  checksum: string;
  createdAt: string;
}
export interface ListDownloadsInput extends SessionIdInput {
  filename?: string;
  contentType?: string;
  limit?: number;
  offset?: number;
}
export interface ListDownloadsResult {
  sessionId: string;
  downloads: DownloadDTO[];
  page: BoundedCollection;
}
export interface GetDownloadInput {
  downloadId: string;
  maxBytes?: number;
}
export interface GetDownloadResult extends DownloadDTO {
  content: BoundedBinary;
}

export interface GetSessionLogsInput extends SessionIdInput {
  limit?: number;
  maxBytes?: number;
}
export interface SessionLogDTO {
  method: string;
  pageId: number;
  timestamp: number | null;
  request: BoundedText;
  response: BoundedText;
}
export interface GetSessionLogsResult {
  sessionId: string;
  logs: SessionLogDTO[];
  page: BoundedCollection;
}
export interface GetSessionReplayInput extends SessionIdInput {
  limit?: number;
}
export interface ReplayPageDTO {
  pageId: string;
  startedAt: string | null;
  endedAt: string | null;
  playlistUrl: string;
}
export interface GetSessionReplayResult {
  sessionId: string;
  pages: ReplayPageDTO[];
  page: BoundedCollection;
}

export interface RawSessionLog {
  method: string;
  pageId: number;
  timestamp: number | null;
  requestParams: unknown;
  requestBody: string;
  responseResult: unknown;
  responseBody: string;
}
```

The port must be:

```ts
export const IDEMPOTENCY_METADATA_KEY = "_render_tasks_idempotency_key";

export interface BrowserbasePort {
  createContext(projectId?: string): Promise<{ contextId: string }>;
  deleteContext(contextId: string): Promise<boolean>;
  findSession(idempotencyKey: string): Promise<SessionDTO | null>;
  createSession(input: CreateSessionInput): Promise<SessionDTO>;
  getSession(sessionId: string): Promise<SessionDTO>;
  closeSession(sessionId: string): Promise<SessionDTO>;
  runActions(input: RunActionsInput): Promise<ActionResultDTO[]>;
  captureScreenshot(input: CaptureScreenshotInput): Promise<Uint8Array>;
  uploadFiles(input: UploadFilesInput): Promise<void>;
  listDownloads(input: ListDownloadsInput): Promise<DownloadDTO[]>;
  getDownloadMetadata(downloadId: string): Promise<DownloadDTO>;
  getDownloadContent(downloadId: string): Promise<Uint8Array>;
  getSessionLogs(sessionId: string): Promise<RawSessionLog[]>;
  getSessionReplay(sessionId: string): Promise<ReplayPageDTO[]>;
}
export interface BrowserbaseDeps { browserbase: BrowserbasePort; }
export function browserbasePort(
  options?: { apiKey?: string; projectId?: string; fetchImpl?: FetchLike },
): BrowserbasePort;
export const defaultDeps: BrowserbaseDeps;
```

- [ ] **Step 1: Create the package manifests**

Use:

```json
{
  "name": "@render-lab/tasks-browserbase",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "peerDependencies": { "@renderinc/sdk": "0.6.0" },
  "dependencies": {
    "@browserbasehq/sdk": "^2.15.0",
    "@render-lab/tasks-core": "workspace:*",
    "playwright-core": "^1.61.1"
  },
  "devDependencies": {
    "@renderinc/sdk": "0.6.0",
    "@types/node": "^26.1.1",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

- [ ] **Step 2: Write failing client tests**

Test lazy construction, `maxRetries: 0`, environment fallback for `BROWSERBASE_PROJECT_ID`, reserved metadata overwrite, ISO date mapping, and CDP cleanup in `finally`. Mock the SDK and `chromium.connectOverCDP` at the module boundary.

- [ ] **Step 3: Run client tests to verify they fail**

Run:

```bash
pnpm install
pnpm -C packages/tasks-browserbase test -- client.test.ts
```

Expected: FAIL because the client is not implemented.

- [ ] **Step 4: Implement the lazy SDK and Playwright port**

Construct `new Browserbase({ apiKey: apiKey(), maxRetries: 0 })` on first port call, not at module import. For browser operations:

1. Retrieve the session debug WebSocket URL from the SDK.
2. Call `chromium.connectOverCDP(wsUrl)`.
3. Use `browser.contexts()[0]` and `context.pages()[0]`.
4. Perform only the requested bounded operation.
5. Call `browser.close()` in `finally`.

Closing the local CDP connection must not release a `keepAlive` session. `closeSession` explicitly sends `REQUEST_RELEASE`.

Implement `findSession` with Browserbase's session metadata query for `_render_tasks_idempotency_key`. Return terminal sessions too, so a retry never silently starts a second paid session.

- [ ] **Step 5: Define retry constants**

```ts
export const BROWSERBASE_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const BROWSERBASE_CONVERGENT_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
export const BROWSERBASE_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
};
```

Session creation uses `BROWSERBASE_CONVERGENT_RETRY` because it is find-or-create by metadata. Session close and context delete are convergent. Context create, actions, screenshot capture, and uploads use no retries. Reads, download retrieval, logs, and replay metadata use read retry.

- [ ] **Step 6: Verify the scaffold**

Run:

```bash
pnpm -C packages/tasks-browserbase typecheck
```

Expected: PASS with no TypeScript errors.

- [ ] **Step 7: Commit**

```bash
git add packages/tasks-browserbase pnpm-lock.yaml
git commit -m "feat: define Browserbase task pack contract"
```

---

### Task 8: Implement Browserbase context and session lifecycle test-first

**Files:**

- Create: `packages/tasks-browserbase/src/createContext.ts`
- Create: `packages/tasks-browserbase/src/deleteContext.ts`
- Create: `packages/tasks-browserbase/src/createSession.ts`
- Create: `packages/tasks-browserbase/src/getSession.ts`
- Create: `packages/tasks-browserbase/src/closeSession.ts`
- Modify: `packages/tasks-browserbase/src/index.ts`
- Create or modify: `packages/tasks-browserbase/test/tasks.test.ts`

**Interfaces:**

- Consumes: Context and session DTOs from Task 7.
- Produces: `browserbase.createContext`, `browserbase.deleteContext`, `browserbase.createSession`, `browserbase.getSession`, and `browserbase.closeSession`.

- [ ] **Step 1: Write failing lifecycle tests**

Cover:

- Context creation uses zero retries and returns only `contextId`.
- Repeated context deletion returns `deleted: false` instead of throwing on 404.
- Session creation rejects a blank idempotency key.
- Session creation returns a metadata match without calling create.
- Session creation stores the reserved key, preserves other user metadata, and returns `created: true`.
- A metadata match with `COMPLETED`, `ERROR`, or `TIMED_OUT` still returns `created: false`.
- Session close returns unchanged for a terminal session and releases a pending or running session once.

```ts
it("does not replace a terminal idempotency match", async () => {
  const terminal = session({ sessionId: "sess_1", status: "COMPLETED" });
  const createSession = vi.fn();
  const result = await createSessionImpl(
    { idempotencyKey: "browser-job-42" },
    fakeDeps({
      findSession: async () => terminal,
      createSession,
    }),
  );
  expect(result).toEqual({ ...terminal, created: false });
  expect(createSession).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run lifecycle tests to verify they fail**

Run:

```bash
pnpm -C packages/tasks-browserbase test -- tasks.test.ts
```

Expected: FAIL because lifecycle task files do not exist.

- [ ] **Step 3: Implement the five lifecycle tasks**

Follow the standard `*Impl` plus `task()` wrapper pattern. Validate `timeoutSeconds` between 60 and 21,600. Validate viewport dimensions as positive integers. Do not return `connectUrl` or debug URLs from session lifecycle tasks.

- [ ] **Step 4: Run lifecycle tests**

Run:

```bash
pnpm -C packages/tasks-browserbase test -- tasks.test.ts
```

Expected: All lifecycle tests pass.

- [ ] **Step 5: Review gate**

Review the five operations together. Confirm only context and session IDs cross calls, session creation is idempotent, context creation has zero retries, and session close is convergent.

- [ ] **Step 6: Commit**

```bash
git add packages/tasks-browserbase/src packages/tasks-browserbase/test/tasks.test.ts
git commit -m "feat: add Browserbase session lifecycle"
```

---

### Task 9: Implement Browserbase actions and artifact transfer test-first

**Files:**

- Create: `packages/tasks-browserbase/src/runActions.ts`
- Create: `packages/tasks-browserbase/src/captureScreenshot.ts`
- Create: `packages/tasks-browserbase/src/uploadFiles.ts`
- Create: `packages/tasks-browserbase/src/listDownloads.ts`
- Create: `packages/tasks-browserbase/src/getDownload.ts`
- Modify: `packages/tasks-browserbase/src/index.ts`
- Modify: `packages/tasks-browserbase/test/tasks.test.ts`
- Modify: `packages/tasks-browserbase/test/client.test.ts`

**Interfaces:**

- Consumes: Action, screenshot, upload, and download DTOs from Task 7.
- Produces: `browserbase.runActions`, `browserbase.captureScreenshot`, `browserbase.uploadFiles`, `browserbase.listDownloads`, and `browserbase.getDownload`.

- [ ] **Step 1: Write failing browser action tests**

Cover each action variant. Assert `extractText` is bounded. Assert 1 to 50 actions are accepted. Assert unknown actions reach a `never` check at compile time rather than a permissive default.

Implementation switch shape:

```ts
switch (action.type) {
  case "goto":
    await page.goto(action.url, { waitUntil: action.waitUntil ?? "load" });
    break;
  case "click":
    await page.locator(action.selector).click();
    break;
  case "fill":
    await page.locator(action.selector).fill(action.value);
    break;
  case "press":
    if (action.selector) await page.locator(action.selector).press(action.key);
    else await page.keyboard.press(action.key);
    break;
  case "select":
    await page.locator(action.selector).selectOption(action.value);
    break;
  case "waitForSelector":
    await page.locator(action.selector).waitFor({ state: action.state });
    break;
  case "extractText":
    text = boundedText(
      (await page.locator(action.selector).innerText()) ?? "",
      action.maxBytes ?? 262_144,
    );
    break;
  default: {
    const exhaustive: never = action;
    throw new Error(`Unsupported browser action: ${String(exhaustive)}`);
  }
}
```

- [ ] **Step 2: Write failing artifact tests**

Test:

- A 100-byte PNG under a 128-byte cap returns base64 and metadata.
- A screenshot above the cap throws before crossing the task boundary.
- `quality` is allowed only for JPEG and must be from 0 through 100.
- Uploads strictly validate base64 and cap aggregate decoded bytes at 1 MiB by default.
- Download listing returns metadata only and caps `limit` at 100.
- Download retrieval fetches metadata first and does not fetch content when `byteCount > maxBytes`.

- [ ] **Step 3: Run action and artifact tests to verify they fail**

Run:

```bash
pnpm -C packages/tasks-browserbase test -- tasks.test.ts client.test.ts
```

Expected: FAIL because action and artifact files are missing.

- [ ] **Step 4: Implement browser actions**

Use `BROWSERBASE_NO_RETRY`. Default `actionTimeoutMs` to 30,000 and cap it at 120,000. Return URL and title after each action to make partial progress diagnosable. Never automatically replay an action after an ambiguous connection failure.

- [ ] **Step 5: Implement screenshot and transfer tasks**

Use these limits:

- Screenshot default and maximum: 524,288 and 2,097,152 bytes.
- Upload aggregate default and maximum: 1,048,576 and 2,097,152 decoded bytes.
- Download default and maximum: 1,048,576 and 2,097,152 bytes.
- Download list default and maximum: 20 and 100 records.

Screenshot capture and upload use `BROWSERBASE_NO_RETRY`. Download list and retrieval use `BROWSERBASE_READ_RETRY`.

- [ ] **Step 6: Run focused tests and typecheck**

Run:

```bash
pnpm -C packages/tasks-browserbase test -- tasks.test.ts client.test.ts
pnpm -C packages/tasks-browserbase typecheck
```

Expected: All focused tests pass. The exhaustive switch and all DTOs typecheck.

- [ ] **Step 7: Review gate**

Confirm action execution, screenshots, and uploads have zero retries. Confirm no Playwright page, locator, response, or `Buffer` crosses a task boundary. Confirm download metadata is checked before binary retrieval.

- [ ] **Step 8: Commit**

```bash
git add packages/tasks-browserbase/src packages/tasks-browserbase/test
git commit -m "feat: add bounded Browserbase actions and artifacts"
```

---

### Task 10: Finish Browserbase observability, docs, and package review

**Files:**

- Create: `packages/tasks-browserbase/src/getSessionLogs.ts`
- Create: `packages/tasks-browserbase/src/getSessionReplay.ts`
- Create: `packages/tasks-browserbase/README.md`
- Create: `packages/tasks-browserbase/test/tasks.live.test.ts`
- Modify: `packages/tasks-browserbase/src/index.ts`
- Modify: `packages/tasks-browserbase/test/tasks.test.ts`

**Interfaces:**

- Consumes: Session log and replay DTOs from Task 7.
- Produces: `browserbase.getSessionLogs` and `browserbase.getSessionReplay`, completing the 12-task pack.

- [ ] **Step 1: Write failing observability tests**

Test:

- Session logs default to 100 entries and cap at 500.
- Request params and response results are serialized to JSON, then bounded.
- Aggregate log output defaults to 262,144 bytes and truncates with metadata.
- Replay returns page metadata and signed playlist URLs only.
- Replay defaults to 20 pages and caps at 100.
- Replay never downloads HLS manifests or media segments.

- [ ] **Step 2: Run observability tests to verify they fail**

Run:

```bash
pnpm -C packages/tasks-browserbase test -- tasks.test.ts
```

Expected: FAIL because observability task files do not exist.

- [ ] **Step 3: Implement observability tasks**

Wrap both with `BROWSERBASE_READ_RETRY`. For logs, bound request and response fields independently and stop adding records at the aggregate cap. For replay, map only `pageId`, timestamps, and the signed playlist URL.

- [ ] **Step 4: Add the opt-in live test**

Create one `RUN_LIVE`-guarded test that:

1. Creates a context.
2. Creates an idempotent session using that context.
3. Navigates to `https://example.com` and extracts the `h1`.
4. Captures a capped screenshot.
5. Closes the session.
6. Retrieves logs and replay metadata.
7. Deletes the context in `finally`.

Do not mark E2E verification until a contributor runs the test with a real `BROWSERBASE_API_KEY`.

- [ ] **Step 5: Write the package README**

Document:

- All 12 tasks, their retry class, and output defaults.
- `BROWSERBASE_API_KEY` as required and `BROWSERBASE_PROJECT_ID` as optional when the key can infer the project.
- Lazy credential loading and SDK retries disabled.
- The reserved `_render_tasks_idempotency_key`.
- Session and context ID-only boundaries.
- Reconnect-per-operation and explicit close semantics.
- Browser action non-retry behavior.
- Bounded screenshots, uploads, downloads, logs, and replay URL-only behavior.
- The lack of a general session-completion webhook.
- Tier 1 and live-test commands.

- [ ] **Step 6: Run the package-level gate**

Run:

```bash
pnpm -C packages/tasks-browserbase build
pnpm -C packages/tasks-browserbase test
pnpm -C packages/tasks-browserbase typecheck
```

Expected: Build and typecheck pass. Tier 1 tests pass. The live suite is skipped when `RUN_LIVE` is unset.

- [ ] **Step 7: Package review gate**

Reject the package unless:

- `src/index.ts` exports exactly all 12 wrapped tasks and 12 raw implementations.
- Every task name starts with `browserbase.` and matches the approved surface.
- `@browserbasehq/sdk` is constructed with `maxRetries: 0`.
- All Playwright connections close in `finally`.
- All side-effecting browser actions use zero retries.
- Replay returns URLs and metadata, not video bytes.
- No webhook export exists.
- The README matches code defaults.

- [ ] **Step 8: Commit**

```bash
git add packages/tasks-browserbase
git commit -m "feat: complete Browserbase agent execution pack"
```

---

### Task 11: Build the `browser-code-agent` composition example

**Files:**

- Create: `examples/browser-code-agent/package.json`
- Create: `examples/browser-code-agent/tsconfig.json`
- Create: `examples/browser-code-agent/.env.example`
- Create: `examples/browser-code-agent/README.md`
- Create: `examples/browser-code-agent/src/config.ts`
- Create: `examples/browser-code-agent/src/pipeline.ts`
- Create: `examples/browser-code-agent/src/main.ts`
- Create: `examples/browser-code-agent/src/cron-trigger.ts`
- Create: `examples/browser-code-agent/test/browser-code-agent.test.ts`
- Create: `examples/browser-code-agent/test/browser-code-agent.live.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**

- Consumes:

```ts
browserbase.createSession
browserbase.runActions
browserbase.captureScreenshot
browserbase.closeSession
e2b.createSandbox
e2b.writeFiles
e2b.runCode
e2b.readFile
e2b.killSandbox
```

- Produces:

```ts
export interface BrowserCodeAgentInput {
  url?: string;
  selector?: string;
  analysisCode?: string;
  idempotencyKey?: string;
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

export const run = task(
  { name: "browserCodeAgent.run" },
  async function run(
    input: BrowserCodeAgentInput = {},
  ): Promise<BrowserCodeAgentResult>;
);
```

- [ ] **Step 1: Create the example manifest**

Use:

```json
{
  "name": "@render-lab/browser-code-agent",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx src/main.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/main.js",
    "trigger:cron": "node dist/cron-trigger.js",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:live": "vitest run"
  },
  "dependencies": {
    "@render-lab/tasks-browserbase": "workspace:*",
    "@render-lab/tasks-e2b": "workspace:*",
    "@render-lab/triggers": "workspace:*",
    "@renderinc/sdk": "0.6.0"
  },
  "devDependencies": {
    "@types/node": "^26.1.1",
    "tsx": "^4.23.0",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  }
}
```

Do not add `@render-lab/tasks-storage`.

- [ ] **Step 2: Write the failing composition test**

The Tier 1 test must call raw implementations with fake ports and prove the whole data path:

1. Create a Browserbase session.
2. Run `goto` and `extractText`.
3. Capture a small PNG.
4. Create an E2B sandbox.
5. Write `/work/page.json` and `/work/screenshot.png`.
6. Run analysis code.
7. Read `/work/report.md`.
8. Close the session and kill the sandbox.

Use a dependency-injected orchestration function:

```ts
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
```

`runPipeline(input, ops)` contains the composition logic. The wrapped `run` supplies real package tasks. The hermetic test supplies adapters around raw `*Impl` functions with fake ports.

Assert the written screenshot is the exact bounded Browserbase base64, the analysis receives only file paths, the report is returned before sandbox cleanup, and both cleanup calls run.

- [ ] **Step 3: Run the composition test to verify it fails**

Run:

```bash
pnpm install
pnpm -C examples/browser-code-agent test -- browser-code-agent.test.ts
```

Expected: FAIL because the example pipeline does not exist.

- [ ] **Step 4: Implement config and pipeline**

Resolve:

- `url` from input, then `BROWSER_CODE_URL`, defaulting to `https://example.com`.
- `selector` from input, then `BROWSER_CODE_SELECTOR`, defaulting to `body`.
- `analysisCode` from input, then a fixed Python script that reads `/work/page.json` and writes `/work/report.md`.
- `idempotencyKey` from input or `${url}:${selector}` hashed with SHA-256.

Create separate derived keys `${base}:browser` and `${base}:sandbox`. Use `keepAlive: true` so each task can reconnect. Always close the Browserbase session and kill the E2B sandbox in `finally`. If the main operation and cleanup both fail, preserve the main error and log cleanup failures without replacing it.

Use:

- Browser text `maxBytes: 262_144`.
- Screenshot `maxBytes: 524_288`.
- E2B `writeFiles.maxTotalBytes: 1_048_576`.
- E2B code stdout and stderr `maxOutputBytes: 65_536`.
- Report `maxBytes: 262_144`.

Map the successful `ReadFileResult` to `BoundedText` explicitly:

```ts
const report: BoundedText = {
  text: reportFile.content,
  byteCount: reportFile.byteCount,
  returnedBytes: reportFile.returnedBytes,
  maxBytes: reportFile.maxBytes,
  truncated: false,
};
```

- [ ] **Step 5: Implement entry points**

`src/main.ts` imports `./pipeline.js` and registers `ping`. `src/cron-trigger.ts` calls `runCron({ task: process.env.CRON_TASK ?? "browserCodeAgent.run" })`. Match the existing example structure.

- [ ] **Step 6: Add the live test**

Create `browser-code-agent.live.test.ts` behind `describe.skipIf(!process.env.RUN_LIVE)`. It runs against `https://example.com`, asserts a non-empty report, and relies on the pipeline's `finally` cleanup.

- [ ] **Step 7: Document the exact storage design**

In the README, state:

> This example does not depend on `tasks-storage`. Browserbase stores session replay
> and download artifacts, and E2B provides the temporary filesystem used during code
> analysis. The workflow transfers only capped text and a screenshot of at most 512
> KiB, reads the capped report before cleanup, and then closes both vendor resources.
> The report is not durable after the run. Add a future storage task after `readFile`
> if long-term retention is required.

Document `BROWSERBASE_API_KEY`, optional `BROWSERBASE_PROJECT_ID`, `E2B_API_KEY`, optional `E2B_API_URL`, `BROWSER_CODE_URL`, `BROWSER_CODE_SELECTOR`, `WORKFLOW_SLUG`, `RENDER_API_KEY`, and `RUN_LIVE`.

- [ ] **Step 8: Run the example gate**

Run:

```bash
pnpm -C examples/browser-code-agent build
pnpm -C examples/browser-code-agent test
pnpm -C examples/browser-code-agent typecheck
```

Expected: Build and typecheck pass. The Tier 1 composition test passes. The live test is skipped when `RUN_LIVE` is unset.

- [ ] **Step 9: Review gate**

Reject the example if it imports `tasks-storage`, returns screenshot base64 in the final workflow result, omits cleanup, or uses package default ports in Tier 1 tests.

- [ ] **Step 10: Commit**

```bash
git add examples/browser-code-agent pnpm-lock.yaml
git commit -m "feat: add browser code agent example"
```

---

### Task 12: Run Wave 2 verification and registration review

**Files:**

- Modify only files required to fix failures found by this gate.
- Do not modify `docs/verification-tracker.md` unless a real live test succeeds.

**Interfaces:**

- Consumes: Completed Node.js baseline, shared bounded helpers, both 12-task packs, and the composition example.
- Produces: A buildable, type-safe, hermetically tested Wave 2.

- [ ] **Step 1: Verify dependency versions and SDK placement**

Run:

```bash
pnpm why @renderinc/sdk -r
pnpm -C packages/tasks-e2b list @e2b/code-interpreter
pnpm -C packages/tasks-browserbase list @browserbasehq/sdk playwright-core
```

Expected: Every task pack resolves the shared exact SDK 0.6.0 peer. E2B resolves 2.6.1 or a newer compatible 2.x release. Browserbase resolves 2.15.0 or a newer compatible 2.x release. Playwright Core resolves 1.61.1 or a newer compatible 1.x release.

- [ ] **Step 2: Run package-level gates again**

Run:

```bash
pnpm -C packages/tasks-core build
pnpm -C packages/tasks-core test
pnpm -C packages/tasks-core typecheck
pnpm -C packages/tasks-e2b build
pnpm -C packages/tasks-e2b test
pnpm -C packages/tasks-e2b typecheck
pnpm -C packages/tasks-browserbase build
pnpm -C packages/tasks-browserbase test
pnpm -C packages/tasks-browserbase typecheck
pnpm -C examples/browser-code-agent build
pnpm -C examples/browser-code-agent test
pnpm -C examples/browser-code-agent typecheck
```

Expected: Every command exits with status 0. Live suites report skipped tests without `RUN_LIVE`.

- [ ] **Step 3: Run the whole-wave gate**

Run:

```bash
pnpm -r build
pnpm -r test
pnpm -r typecheck
```

Expected: All workspace packages build, all Tier 1 tests pass without network or secrets, all live tests skip, and all packages typecheck.

- [ ] **Step 4: Verify all 24 task registrations**

Run the local task server:

```bash
render workflows dev -- pnpm -C examples/browser-code-agent dev
```

In another terminal, run:

```bash
render workflows tasks list --local
```

Expected: The list includes these 24 names exactly:

```text
e2b.createSandbox
e2b.getSandbox
e2b.pauseSandbox
e2b.resumeSandbox
e2b.killSandbox
e2b.runCommand
e2b.runCode
e2b.writeFiles
e2b.readFile
e2b.listFiles
e2b.getSandboxLogs
e2b.getSandboxMetrics
browserbase.createContext
browserbase.deleteContext
browserbase.createSession
browserbase.getSession
browserbase.closeSession
browserbase.runActions
browserbase.captureScreenshot
browserbase.uploadFiles
browserbase.listDownloads
browserbase.getDownload
browserbase.getSessionLogs
browserbase.getSessionReplay
```

The list also includes `browserCodeAgent.run` and `ping`. Stop the local server after checking registration.

- [ ] **Step 5: Perform the final Wave 2 review**

Check:

- The Node.js baseline is consistent in active docs and package metadata.
- Both ADRs are indexed.
- Each pack has exactly 12 task files and no webhook directory.
- Every operation has a raw implementation, wrapped task, exported DTO, fake-port Tier 1 test, documented retry class, and README row.
- All create idempotency keys use reserved vendor metadata and find-before-create.
- Every action or execution task has zero retries.
- Every returned document, log, screenshot, download, result, or list has an explicit cap.
- The example uses only bounded task outputs and existing vendor-managed sinks.
- No E2E box is checked from unit-test evidence.

- [ ] **Step 6: Commit gate fixes**

If verification required fixes:

```bash
git add packages/tasks-core packages/tasks-e2b packages/tasks-browserbase examples/browser-code-agent package.json pnpm-lock.yaml README.md AGENTS.md docs/adr
git commit -m "fix: satisfy Wave 2 verification gates"
```

If no files changed, do not create an empty commit.

## Self-review notes

- **Spec coverage:** Tasks 3 through 6 implement all 12 E2B operations. Tasks 7 through 10 implement all 12 Browserbase operations. Task 11 implements `browser-code-agent`. Task 12 runs package and wave gates.
- **Node.js baseline:** Task 1 creates ADR-0019 and updates the root engine, toolchain pin, README, AGENTS.md, lockfile, and ADR index.
- **Bounded outputs:** Task 2 defines shared JSON shapes and ADR-0020. Both packs apply explicit text, binary, collection, and log limits.
- **Idempotency:** E2B sandbox and Browserbase session creation use caller keys in `_render_tasks_idempotency_key` metadata and return existing terminal resources rather than duplicating paid work.
- **Retry safety:** Commands, code, browser actions, context creation, screenshot capture, and uploads use zero retries. Reads and convergent lifecycle operations use bounded durable retry.
- **JSON-only lifecycle:** No vendor client, sandbox handle, CDP URL, Playwright object, byte buffer, stream, blob, or `Date` crosses a task boundary.
- **Storage dependency:** The example does not assume `tasks-storage` exists. It uses Browserbase-managed artifacts and the E2B temporary filesystem, returns a bounded report before cleanup, and documents that the result is not retained after the run.
- **No webhooks:** Neither vendor has a webhook directory or subpath in this wave.
- **Dependency freshness:** Versions were checked on 2026-07-13. `@renderinc/sdk` remains fixed at 0.6.0 as required.
- **Type consistency:** The example's operation interface uses the exact task input and result names defined by the two packs.
- **Execution order:** Tasks 1 and 2 run first. Tasks 3 through 6 and Tasks 7 through 10 can then proceed as two independent package tracks. Task 11 waits for both package review gates. Task 12 runs last.
