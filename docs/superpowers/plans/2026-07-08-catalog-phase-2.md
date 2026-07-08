# Catalog Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the moat + escape hatches — `tasks-agent` (durable ReAct loop, flagship), `tasks-http`, `tasks-email` (Resend + console fallback) — and the durable-agent example that survives a mid-loop restart and writes to Notion.

**Architecture:** Same one-task-per-file package contract as Phase 1 (port injected via `deps`, faked in tests; `*Impl` + wrapped `task`; JSON DTOs; baked-in retry). Two new patterns: (1) **agent tools are Render tasks** — the loop dispatches each tool call as a durable subtask, so tool calls get their own retry + dashboard lineage and replay from checkpoint on restart; (2) **durable waits are poll-with-retry** (`http.poll`, `email.awaitReply`) — throw-until-condition + a long retry policy, as established in Phase 1 (`slack.awaitReaction`).

**Tech Stack:** TypeScript (ESM/NodeNext), `@renderinc/sdk` 0.6.0 (pinned peer dep), pnpm workspaces, vitest. `tasks-agent` composes `@render-lab/tasks-llm` (workspace dep). `tasks-email` uses Resend via `fetch` (no SDK dep) + a console fallback. `tasks-http` is `fetch`-only.

## Global Constraints

_Copied verbatim from AGENTS.md. Every task's requirements implicitly include these._

- `@renderinc/sdk` is a **peer dependency pinned to exact `0.6.0`**; also a devDependency at `0.6.0`. Never a regular dependency.
- Task names are namespaced `namespace.taskName`; **one namespace per package; one task per file**.
- **Only JSON-serializable DTOs** cross a task boundary — never a vendor SDK object, never a function.
- **Export both** the wrapped `x` task and the raw `xImpl` (deps default to real ones) for every operation.
- **Every task ships a vendor-appropriate retry** in the package's `retry.ts`; vendor SDK/library retries are OFF.
- Credentials are read **lazily at first use, never at import**; a missing credential fails close to the task that needs it (console/degraded fallback where the Phase 1/existing packages already do so).
- New tasks must be re-exported from the package `index.ts` (otherwise they never register).
- New env vars go in the package README env contract AND the example `.env.example`.
- **Two-tier tests** (ADR-0010): Tier 1 `*.test.ts` hermetic (no secrets/network, fakes at the port boundary), gates `pnpm -r test`; Tier 2 `*.live.test.ts` guarded by `describe.skipIf(!process.env.RUN_LIVE)`, run only via `pnpm test:live`.
- Node 18+, pnpm 10+. TS strict base config (`noUncheckedIndexedAccess`, `isolatedModules`).
- Template packages to mirror: **`tasks-slack`** (thin cap w/ console fallback + a poll-with-retry task), **`tasks-llm`** (cap with an adapter + `extractJson`), **`examples/deep-research`** (example composing scrape+llm+notion).

---

## Task 1: ADR-0012 (durable agent loop) + Phase 2 scaffolding + install

**Files:**
- Create: `docs/adr/0012-durable-agent-loop.md`
- Modify: `docs/adr/README.md` (add index row)
- Create (package.json + tsconfig only, NO src/tests): `packages/tasks-http/`, `packages/tasks-email/`, `packages/tasks-agent/`, `examples/durable-agent/`
- Then run `pnpm install` once.

**Interfaces:**
- Produces: installed workspace so Tasks 2–5 can build/test their own dirs without running install.

- [ ] **Step 1: Write ADR-0012** (`docs/adr/0012-durable-agent-loop.md`), mirroring an existing ADR's structure. Context: a ReAct agent needs to survive a crash mid-loop. Decision: (a) **tools are Render tasks** — a tool is a `ToolBinding { spec: AgentTool; run(args): Promise<string> }` whose `run` awaits a wrapped task, so each tool call is a durable subtask; (b) the LLM decision is its own task (`agent.step`), also a durable subtask; (c) `agent.loop` is a task that drives step→tool→step; on restart the loop task re-runs but its completed subtasks (steps + tool calls) replay from the SDK's checkpoint cache, fast-forwarding to where it crashed. Consequence: the loop must be **deterministic given history** and must call *wrapped tasks* (not impls) for anything that should checkpoint. Alternatives rejected: tools as plain JS functions (no per-tool lineage/retry); orchestrating the loop entirely in user code (loses the reusable `agent.loop` task). Status: Accepted.

- [ ] **Step 2: Add ADR-0012 to the index** (`docs/adr/README.md`) — one row matching the existing format.

- [ ] **Step 3: Scaffold package.json + tsconfig only** (no src, no tests), mirroring the templates:
  - `packages/tasks-http` — name `@render-lab/tasks-http`; no vendor dep (uses global `fetch`); peer+dev `@renderinc/sdk 0.6.0`; devDep `vitest ^4.1.0`; scripts incl. `test` + `test:live` (`vitest run`).
  - `packages/tasks-email` — name `@render-lab/tasks-email`; no vendor dep (Resend via `fetch`); same peer/dev/scripts.
  - `packages/tasks-agent` — name `@render-lab/tasks-agent`; regular dep `"@render-lab/tasks-llm": "workspace:*"`; same peer/dev/scripts.
  - `examples/durable-agent` — mirror `examples/deep-research` package.json+tsconfig; `private:true`; deps `@render-lab/tasks-agent`, `@render-lab/tasks-llm`, `@render-lab/tasks-notion`, `@render-lab/tasks-http`, `@render-lab/triggers`, `@renderinc/sdk 0.6.0`; devDeps tsx/typescript/@types/node/vitest; scripts dev/build/start/trigger:cron/typecheck + `test`/`test:live` (`vitest run`).
  - Every tsconfig: `{"extends":"../../tsconfig.base.json","compilerOptions":{"outDir":"dist","rootDir":"src"},"include":["src"]}` (match issue-triage/deep-research).

- [ ] **Step 4: Install once.** Run `pnpm install` from the repo root; confirm it links the 4 new workspace projects and succeeds. This is the ONLY agent allowed to run `pnpm install` / edit root+docs files.

---

## Task 2: `tasks-http` package (cap)

**Files:**
- Create: `packages/tasks-http/package.json` (exists), `tsconfig.json` (exists), `README.md`
- Create: `packages/tasks-http/src/{types,client,retry,index}.ts`
- Create: `packages/tasks-http/src/{request,poll,webhookVerify}.ts`
- Test: `packages/tasks-http/test/{request,poll,webhookVerify}.test.ts`

**Interfaces:**
- Produces (task names): `http.request`, `http.poll`, `http.webhookVerify`.
- Produces (port): `HttpPort { fetch: FetchLike }` + `HttpDeps { http: HttpPort }`, default backed by global `fetch`. Mirror `tasks-slack`'s `FetchLike`/injection so tests never hit the network.
- Produces (DTOs):
```ts
// types.ts
export type Json = string|number|boolean|null|Json[]|{[k:string]:Json};
export interface RequestInput { method?: "GET"|"POST"|"PUT"|"PATCH"|"DELETE"; url: string; headers?: Record<string,string>; query?: Record<string,string>; body?: Json | string; timeoutMs?: number; }
export interface RequestResult { status: number; ok: boolean; headers: Record<string,string>; body: string; json?: Json; }   // json set when response is application/json
export interface PollInput { url: string; method?: "GET"|"POST"; headers?: Record<string,string>; until: PollMatch; intervalHintMs?: number; }
export interface PollMatch { status?: number; jsonEquals?: { path: string; value: Json }; }   // declarative (JSON-serializable) predicate
export interface PollResult { status: number; body: string; json?: Json; matched: true; }
export interface WebhookVerifyInput { payload: string; signature: string; secret: string; algorithm?: "sha256"|"sha1"; scheme?: "hex"|"base64"; }
export interface WebhookVerifyResult { valid: boolean; }
```
- Consumes: nothing (leaf package).

- [ ] **Step 1: Write `retry.ts`** — two policies:
```ts
import type { Retry } from "@renderinc/sdk/workflows";
/** HTTP request — transient network/5xx. Backoff ~1s,2s,4s. */
export const HTTP_RETRY: Retry = { maxRetries: 3, waitDurationMs: 1_000, backoffScaling: 2 };
/** http.poll — durable wait-until; poll ~every 5s for up to ~30m. */
export const POLL_RETRY: Retry = { maxRetries: 360, waitDurationMs: 5_000, backoffScaling: 1 };
```

- [ ] **Step 2: Write `types.ts`** (DTOs above).

- [ ] **Step 3: Write `client.ts`** — `FetchLike` (mirror tasks-slack), `HttpPort`/`HttpDeps`, `defaultDeps = { http: { fetch } }`, and a pure exported helper `buildUrl(url, query?)`. Keep a pure `getJsonPath(json, path)` helper (dot-path lookup) for poll matching.

- [ ] **Step 4: Write the failing test for `requestImpl`** (`test/request.test.ts`):
```ts
import { describe, expect, it, vi } from "vitest";
import { requestImpl } from "../src/request.js";
describe("requestImpl", () => {
  it("returns status/ok/body and parses JSON bodies", async () => {
    const fetch = vi.fn(async () => ({ status: 200, ok: true, headers: new Map([["content-type","application/json"]]), text: async () => '{"a":1}' }));
    const res = await requestImpl({ url: "https://x/y", query: { q: "1" } }, { http: { fetch } } as any);
    expect(fetch.mock.calls[0]![0]).toBe("https://x/y?q=1");
    expect(res.status).toBe(200); expect(res.ok).toBe(true); expect(res.json).toEqual({ a: 1 });
  });
  it("throws on a 5xx so the durable retry fires", async () => {
    const fetch = vi.fn(async () => ({ status: 503, ok: false, headers: new Map(), text: async () => "down" }));
    await expect(requestImpl({ url: "https://x" }, { http: { fetch } } as any)).rejects.toThrow(/503/);
  });
});
```
Note: adapt the `headers` shape to whatever `client.ts` reads (a `Headers`-like with `.get`/iteration). Keep the fake consistent with the impl.

- [ ] **Step 5: Run it, verify it fails.**

- [ ] **Step 6: Implement the three task files.**
  - `requestImpl` → build URL with query, call `deps.http.fetch`, read text, parse JSON when content-type is JSON; **throw** on network error or `status >= 500` (so the durable retry fires); otherwise return `RequestResult`. Wrap: `task({ name: "http.request", retry: HTTP_RETRY }, requestImpl)`.
  - `pollImpl` → do one fetch; evaluate `until` (status match and/or `getJsonPath` equals); if matched return `PollResult`; else `throw new Error("poll: condition not met")` so `POLL_RETRY` re-polls. Wrap with `POLL_RETRY`.
  - `webhookVerifyImpl` → compute HMAC (`node:crypto`) over `payload` with `secret` using `algorithm`/`scheme`, timing-safe compare to `signature`; return `{ valid }`. Wrap with `{ maxRetries: 0, waitDurationMs: 0 }` (pure, no retry).

- [ ] **Step 7: Write `index.ts`** re-exporting types, port symbols, both retries, helpers, and the three `x`/`xImpl` pairs.

- [ ] **Step 8: Add tests** for `pollImpl` (not-met throws; met returns) and `webhookVerifyImpl` (valid + invalid signature) — hermetic, using `node:crypto` to generate a known-good signature in the test.

- [ ] **Step 9: Write README** — task table + env contract (none required; note `http.poll` is a durable wait-until and `http.request` throws on 5xx to trigger retry).

- [ ] **Step 10: Verify and commit-free** (orchestrator commits): `pnpm -C packages/tasks-http build && pnpm -C packages/tasks-http test` → both pass.

---

## Task 3: `tasks-email` package (cap — Resend + console fallback)

**Files:**
- Create: `packages/tasks-email/package.json` (exists), `tsconfig.json` (exists), `README.md`
- Create: `packages/tasks-email/src/{types,client,retry,render,index}.ts`
- Create: `packages/tasks-email/src/{send,template,awaitReply}.ts`
- Test: `packages/tasks-email/test/{send,template,awaitReply}.test.ts`

**Interfaces:**
- Produces (task names): `email.send`, `email.template`, `email.awaitReply`.
- Produces (port): provider-agnostic `EmailPort { send(msg): Promise<{ id: string|null; delivered: boolean }> }` + optional `InboxPort { findReply(input): Promise<ReplyDTO|null> }`; `EmailDeps { email: EmailPort; inbox?: InboxPort }`. Default `resendPort()` reads `RESEND_API_KEY` lazily and POSTs to `https://api.resend.com/emails` via `fetch`; **when no key is set it logs to console and returns `{ id: null, delivered: false }`** (mirror `tasks-slack` webhook fallback). Default `inbox` is undefined → `awaitReply` throws a clear "no inbox configured" error until one is injected (fail-close; documented POC limitation).
- Produces (DTOs):
```ts
// types.ts
export interface SendInput { to: string|string[]; from: string; subject: string; text?: string; html?: string; replyTo?: string; headers?: Record<string,string>; }
export interface SendResult { id: string|null; delivered: boolean; }
export interface TemplateInput { subject: string; body: string; data?: Record<string,string|number|boolean>; }  // {{var}} substitution
export interface TemplateResult { subject: string; text: string; html: string; }
export interface AwaitReplyInput { toAddress: string; correlationId: string; sinceISO?: string; }
export interface ReplyDTO { from: string; text: string; receivedAt: string; }
export interface AwaitReplyResult { replied: true; from: string; text: string; receivedAt: string; }
```
- Consumes: nothing (leaf package).

- [ ] **Step 1: Write `retry.ts`** — `EMAIL_RETRY` (`{ maxRetries: 4, waitDurationMs: 1_000, backoffScaling: 2 }`) and `AWAIT_REPLY_RETRY` (`{ maxRetries: 240, waitDurationMs: 15_000, backoffScaling: 1 }` — poll ~15s for ~1h).

- [ ] **Step 2: Write `types.ts`** (DTOs above).

- [ ] **Step 3: Write `render.ts`** — pure `renderTemplate(subject, body, data): TemplateResult`: substitute `{{key}}` in subject + body, produce `text` (plain) and a minimal `html` (`<p>` per line, escaped). Export it.

- [ ] **Step 4: Write `client.ts`** — `EmailPort`/`InboxPort`/`EmailDeps`, `resendPort({ fetchImpl?, env? })` (lazy `RESEND_API_KEY`; console fallback when unset; throw on non-ok Resend response so the durable retry fires), `defaultDeps = { email: resendPort() }` (no `inbox`). Mirror `tasks-slack/src/client.ts` structure exactly.

- [ ] **Step 5: Write the failing test for `sendImpl`** (`test/send.test.ts`):
```ts
import { describe, expect, it, vi } from "vitest";
import { sendImpl } from "../src/send.js";
describe("sendImpl", () => {
  it("delegates to the port and reports delivered", async () => {
    const send = vi.fn(async () => ({ id: "re_1", delivered: true }));
    const res = await sendImpl({ to: "a@b.co", from: "me@x.co", subject: "Hi", text: "yo" }, { email: { send } });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "a@b.co", subject: "Hi" }));
    expect(res).toEqual({ id: "re_1", delivered: true });
  });
  it("reports delivered=false on the console fallback", async () => {
    const res = await sendImpl({ to: "a@b.co", from: "me@x.co", subject: "Hi" }, { email: { send: async () => ({ id: null, delivered: false }) } });
    expect(res.delivered).toBe(false);
  });
});
```

- [ ] **Step 6: Run it, verify it fails.**

- [ ] **Step 7: Implement the three task files.**
  - `sendImpl` → `deps.email.send(input)`, return `SendResult`. Wrap `email.send` with `EMAIL_RETRY`.
  - `templateImpl` → `renderTemplate(...)`, return `TemplateResult` (pure; no port). Wrap `email.template` with `{ maxRetries: 0, waitDurationMs: 0 }`.
  - `awaitReplyImpl` → require `deps.inbox` (throw "no inbox configured" if absent); call `inbox.findReply({ toAddress, correlationId, sinceISO })`; if `null` throw `new Error("awaitReply: no reply yet")` so `AWAIT_REPLY_RETRY` re-polls; else return `AwaitReplyResult`. Wrap `email.awaitReply` with `AWAIT_REPLY_RETRY`.

- [ ] **Step 8: Write `index.ts`** re-exporting types, port symbols, both retries, `renderTemplate`, and the three pairs.

- [ ] **Step 9: Add tests** for `templateImpl` (`{{name}}` substitution into subject/text/html) and `awaitReplyImpl` (throws when inbox returns null; returns when it returns a reply; throws "no inbox" when `deps.inbox` absent).

- [ ] **Step 10: Write README** — task table + env contract: `RESEND_API_KEY` (optional; console fallback when unset). Note `awaitReply` needs an injected inbox port (POC limitation) and is a durable wait-until.

- [ ] **Step 11: Verify:** `pnpm -C packages/tasks-email build && pnpm -C packages/tasks-email test` → both pass.

---

## Task 4: `tasks-agent` package (cap, flagship) — plan/step/reflect/loop

**Files:**
- Create: `packages/tasks-agent/package.json` (exists), `tsconfig.json` (exists), `README.md`
- Create: `packages/tasks-agent/src/{types,client,prompts,retry,index}.ts`
- Create: `packages/tasks-agent/src/{plan,step,reflect,loop}.ts`
- Test: `packages/tasks-agent/test/{step,loop,prompts}.test.ts`

**Interfaces:**
- Produces (task names): `agent.plan`, `agent.step`, `agent.reflect`, `agent.loop`.
- Produces (DTOs):
```ts
// types.ts
export type Json = string|number|boolean|null|Json[]|{[k:string]:Json};
export interface AgentTool { name: string; description: string; parameters: { [k:string]: Json }; }   // JSON Schema for args
export interface AgentStepRecord { thought?: string; tool?: string; args?: { [k:string]: Json }; observation?: string; }
export interface AgentAction { type: "tool"|"final"; thought?: string; tool?: string; args?: { [k:string]: Json }; answer?: string; }
export interface PlanInput { goal: string; context?: string; model?: string; }
export interface PlanResult { steps: string[]; model: string; }
export interface StepInput { goal: string; history: AgentStepRecord[]; tools: AgentTool[]; system?: string; model?: string; }
export interface StepResult extends AgentAction { model: string; }
export interface ReflectInput { goal: string; history: AgentStepRecord[]; model?: string; }
export interface ReflectResult { done: boolean; critique: string; model: string; }
export interface LoopInput { goal: string; toolNames?: string[]; maxSteps?: number; system?: string; model?: string; }
export interface LoopResult { answer: string; steps: AgentStepRecord[]; stepCount: number; stoppedReason: "final"|"maxSteps"; }
```
- Produces (tool binding + registry, in `client.ts`):
```ts
export interface ToolBinding { spec: AgentTool; run(args: { [k:string]: Json }): Promise<string>; }  // run awaits a wrapped task; returns an observation string
export interface AgentDeps { step: (input: StepInput) => Promise<StepResult>; tools: Record<string, ToolBinding>; }
export const toolRegistry: Record<string, ToolBinding>;   // module-global, mutated by registerAgentTool
export function registerAgentTool(binding: ToolBinding): void;   // example calls this at load
export const defaultDeps: AgentDeps;   // { step: <wrapped step task>, tools: toolRegistry }
```
- Consumes: `@render-lab/tasks-llm` — use `completeImpl` (or the `chat` port) + `extractJson` to get structured JSON out of the model.

- [ ] **Step 1: Write `retry.ts`** — `AGENT_RETRY: Retry = { maxRetries: 2, waitDurationMs: 1_000, backoffScaling: 2 }` (LLM calls are already retried inside `tasks-llm`; this covers the agent-level orchestration).

- [ ] **Step 2: Write `types.ts`** (DTOs above).

- [ ] **Step 3: Write `prompts.ts`** — pure exported functions that build the LLM prompt strings: `buildStepPrompt(input: StepInput): { system: string; prompt: string }` (instructs the model to return ONLY JSON matching `AgentAction`: either `{"type":"tool","tool":"<name>","args":{...},"thought":"..."}` or `{"type":"final","answer":"...","thought":"..."}`, choosing from the provided `tools`), `buildPlanPrompt`, `buildReflectPrompt`. Keep them pure so they're unit-testable.

- [ ] **Step 4: Write `client.ts`** — `AgentDeps`, `ToolBinding`, module-global `toolRegistry: Record<string,ToolBinding> = {}`, `registerAgentTool(b)` (`toolRegistry[b.spec.name] = b`), and `defaultDeps`. `defaultDeps.step` must reference the **wrapped** `step` task (import lazily to avoid a cycle, or set it in `index.ts`); `defaultDeps.tools = toolRegistry`.

- [ ] **Step 5: Write the failing test for `stepImpl`** (`test/step.test.ts`) with a fake LLM:
```ts
import { describe, expect, it, vi } from "vitest";
import { stepImpl } from "../src/step.js";
const tools = [{ name: "search", description: "search the web", parameters: { type: "object", properties: { q: { type: "string" } } } }];
describe("stepImpl", () => {
  it("parses a tool action from the model", async () => {
    const complete = vi.fn(async () => ({ text: '{"type":"tool","tool":"search","args":{"q":"cats"},"thought":"look it up"}', model: "anthropic/x" }));
    const res = await stepImpl({ goal: "find cats", history: [], tools }, { complete } as any);
    expect(res.type).toBe("tool"); expect(res.tool).toBe("search"); expect(res.args).toEqual({ q: "cats" });
  });
  it("parses a final action", async () => {
    const complete = vi.fn(async () => ({ text: '{"type":"final","answer":"done"}', model: "anthropic/x" }));
    const res = await stepImpl({ goal: "x", history: [], tools }, { complete } as any);
    expect(res).toMatchObject({ type: "final", answer: "done" });
  });
});
```
Note: `stepImpl`'s deps expose `complete` (a `(input: CompleteInput) => Promise<CompleteResult>`), defaulting to `tasks-llm`'s `completeImpl`. Use `extractJson` from `tasks-llm` to tolerate fenced/surrounding text.

- [ ] **Step 6: Run it, verify it fails.**

- [ ] **Step 7: Implement `step.ts`, `plan.ts`, `reflect.ts`.**
  - `stepImpl(input, deps = { complete: completeImpl })` → build prompt via `buildStepPrompt`, call `deps.complete({ prompt, system, model })`, `extractJson` → validate to `AgentAction`, return `{ ...action, model }`. Wrap `agent.step` with `AGENT_RETRY`.
  - `planImpl` → `buildPlanPrompt`, complete, extractJson → `{ steps, model }`. Wrap `agent.plan`.
  - `reflectImpl` → `buildReflectPrompt`, complete, extractJson → `{ done, critique, model }`. Wrap `agent.reflect`.

- [ ] **Step 8: Write the failing test for `loopImpl`** (`test/loop.test.ts`) — the durable driver, tested with injected fakes:
```ts
import { describe, expect, it, vi } from "vitest";
import { loopImpl } from "../src/loop.js";
describe("loopImpl", () => {
  it("runs tools until a final action and returns the answer + history", async () => {
    const step = vi.fn()
      .mockResolvedValueOnce({ type: "tool", tool: "echo", args: { v: "hi" }, model: "m" })
      .mockResolvedValueOnce({ type: "final", answer: "all done", model: "m" });
    const tools = { echo: { spec: { name: "echo", description: "", parameters: {} }, run: vi.fn(async (a: any) => `echoed:${a.v}`) } };
    const res = await loopImpl({ goal: "g", maxSteps: 5 }, { step, tools });
    expect(res.answer).toBe("all done");
    expect(res.stoppedReason).toBe("final");
    expect(res.steps[0]).toMatchObject({ tool: "echo", observation: "echoed:hi" });
    expect(tools.echo.run).toHaveBeenCalledWith({ v: "hi" });
  });
  it("stops at maxSteps with stoppedReason='maxSteps'", async () => {
    const step = vi.fn(async () => ({ type: "tool", tool: "echo", args: {}, model: "m" }));
    const tools = { echo: { spec: { name: "echo", description: "", parameters: {} }, run: async () => "x" } };
    const res = await loopImpl({ goal: "g", maxSteps: 2 }, { step, tools } as any);
    expect(res.stoppedReason).toBe("maxSteps"); expect(res.stepCount).toBe(2);
  });
});
```

- [ ] **Step 9: Run it, verify it fails.**

- [ ] **Step 10: Implement `loop.ts`.** `loopImpl(input, deps = defaultDeps)`:
  - Resolve enabled tools: `input.toolNames ? pick(deps.tools, toolNames) : deps.tools`; build `AgentTool[]` specs from them.
  - Loop `history: AgentStepRecord[] = []`, up to `maxSteps ?? 10`: call `deps.step({ goal, history, tools: specs, system, model })`; if `action.type === "final"` return `{ answer: action.answer ?? "", steps: history, stepCount: history.length, stoppedReason: "final" }`; else find `deps.tools[action.tool]` (if missing, record an error observation and continue), `const observation = await binding.run(action.args ?? {})`, push `{ thought, tool, args, observation }`.
  - If the loop exhausts `maxSteps`, return `{ answer: <last observation or "">, steps, stepCount, stoppedReason: "maxSteps" }`.
  - Wrap `agent.loop` with `AGENT_RETRY`. **Durability note (in a comment):** because `deps.step` is the wrapped `step` task and each `binding.run` awaits a wrapped tool task, a crash mid-loop replays completed subtasks from checkpoint on restart.

- [ ] **Step 11: Write `index.ts`** re-exporting types, `client.ts` symbols (`registerAgentTool`, `toolRegistry`, `defaultDeps`, `AgentDeps`, `ToolBinding`), `AGENT_RETRY`, prompt builders, and the four `x`/`xImpl` pairs. Set `defaultDeps.step = step` here if a cycle forced a late binding.

- [ ] **Step 12: Add `test/prompts.test.ts`** — assert `buildStepPrompt` includes each tool name and the JSON-only instruction; assert `plan`/`reflect` impls parse model JSON (fake `complete`).

- [ ] **Step 13: Write README** — task table, the tools-as-tasks model (link ADR-0012), `registerAgentTool` usage snippet, env contract (inherits `tasks-llm`'s `ANTHROPIC_API_KEY`/`LLM_MODEL`; no new vars).

- [ ] **Step 14: Verify:** `pnpm -C packages/tasks-agent build && pnpm -C packages/tasks-agent test` → both pass.

---

## Task 5: `examples/durable-agent` (agent.loop + llm + notion + http) + two-tier tests

**Files:**
- Create: `examples/durable-agent/package.json` (exists), `tsconfig.json` (exists), `README.md`, `.env.example`
- Create: `examples/durable-agent/src/{main,config,tools,agent,cron-trigger}.ts`
- Test: `examples/durable-agent/test/agent.test.ts` (Tier 1), `examples/durable-agent/test/agent.live.test.ts` (Tier 2)

**Interfaces:**
- Consumes: `@render-lab/tasks-agent` (`loop`, `registerAgentTool`), `@render-lab/tasks-http` (`request`), `@render-lab/tasks-notion` (`appendBlock`, `upsertPage`), `@render-lab/triggers`.
- Produces: workflow `durableAgent.run` returning `LoopResult` and the Notion page id it wrote to.

- [ ] **Step 1: Write `tools.ts`** — define two `ToolBinding`s and register them at module load via `registerAgentTool`:
  - `fetchUrl` — spec `{ name:"fetchUrl", description:"GET a URL and return the first ~4kB of text", parameters:{ type:"object", properties:{ url:{type:"string"} }, required:["url"] } }`; `run: async ({url}) => (await request({ url: String(url) })).body.slice(0, 4000)` (awaits the wrapped `http.request` task → durable subtask).
  - `recordFinding` — spec `{ name:"recordFinding", description:"append a markdown finding to the research Notion page", parameters:{ type:"object", properties:{ markdown:{type:"string"} }, required:["markdown"] } }`; `run: async ({markdown}) => { await appendBlock({ pageId: getPageId(), markdown: String(markdown) }); return "recorded"; }` (awaits wrapped `notion.appendBlock`).
  (`getPageId()` reads the page id from config/module state set by the workflow.)

- [ ] **Step 2: Write `agent.ts`** — `task({ name: "durableAgent.run" }, async (input) => {...})`: load config (goal, notion page/db, model, maxSteps); ensure a Notion target page exists (`upsertPage`); set the page id where `recordFinding` can read it; call `loop({ goal, toolNames: ["fetchUrl","recordFinding"], maxSteps: cfg.maxSteps, model: cfg.model })`; return `{ ...loopResult, pageId }`. Mirror `examples/deep-research/src/research.ts` glue style.

- [ ] **Step 3: Write `config.ts`, `main.ts`, `cron-trigger.ts`** — mirror `examples/deep-research`. `main.ts` imports `./agent.js` (registers `durableAgent.run` + transitively the agent/llm/notion/http tasks) and a `ping` task. `config.ts` resolves `AGENT_GOAL`, `NOTION_PARENT` / `NOTION_DATABASE_ID`, `LLM_MODEL`, `AGENT_MAX_STEPS` from env/overrides.

- [ ] **Step 4: Write the Tier 1 composition test** (`test/agent.test.ts`) — wire `loopImpl` with a fake `step` (scripted: one `fetchUrl` tool action, then `final`) and **real tool bindings** whose `run` calls the task **impls** with fake ports: `requestImpl` with a fake `fetch`, `appendBlockImpl` with a fake Notion port. Assert the agent fetched, recorded a finding to Notion (fake port received the markdown), and returned the final answer. No network/secrets. Example skeleton:
```ts
import { describe, expect, it, vi } from "vitest";
import { loopImpl } from "@render-lab/tasks-agent";
import { requestImpl } from "@render-lab/tasks-http";
import { appendBlockImpl } from "@render-lab/tasks-notion";
describe("durable-agent composition", () => {
  it("fetches a URL then records a finding to Notion, then finishes", async () => {
    const fetch = vi.fn(async () => ({ status: 200, ok: true, headers: new Map([["content-type","text/plain"]]), text: async () => "PAGE BODY" }));
    const notion = { appendBlocks: vi.fn(async () => ({ pageId: "pg_1", appended: 1 })) }; // match NotionPort method used by appendBlockImpl
    const tools = {
      fetchUrl: { spec: { name:"fetchUrl", description:"", parameters:{} }, run: async ({url}: any) => (await requestImpl({ url }, { http: { fetch } } as any)).body },
      recordFinding: { spec: { name:"recordFinding", description:"", parameters:{} }, run: async ({markdown}: any) => { await appendBlockImpl({ pageId: "pg_1", markdown }, { notion } as any); return "recorded"; } },
    };
    const step = vi.fn()
      .mockResolvedValueOnce({ type:"tool", tool:"fetchUrl", args:{ url:"https://x" }, model:"m" })
      .mockResolvedValueOnce({ type:"tool", tool:"recordFinding", args:{ markdown:"# finding\nPAGE BODY" }, model:"m" })
      .mockResolvedValueOnce({ type:"final", answer:"summary", model:"m" });
    const res = await loopImpl({ goal:"research x", maxSteps:5 }, { step, tools } as any);
    expect(res.answer).toBe("summary");
    expect(fetch).toHaveBeenCalled();
    expect(notion.appendBlocks).toHaveBeenCalled();
  });
});
```
Note: match the exact `NotionPort` method name `appendBlockImpl` calls (inspect `packages/tasks-notion/src/client.ts`) and adapt the fake accordingly.

- [ ] **Step 5: Write the Tier 2 live test** (`test/agent.live.test.ts`) guarded by `describe.skipIf(!process.env.RUN_LIVE)` — run the real `durableAgent.run` against a scratch Notion page + a real model; skipped by default.

- [ ] **Step 6: Write README + `.env.example`** — env derived from agent/llm/notion/http contracts (`ANTHROPIC_API_KEY`, `LLM_MODEL`, `NOTION_API_KEY`, `NOTION_PARENT`/`NOTION_DATABASE_ID`, `AGENT_GOAL`, `AGENT_MAX_STEPS`, optional `RUN_LIVE`). README must explain the moat: the loop parks work across a crash and replays completed subtasks (steps + tool calls) from checkpoint on restart.

- [ ] **Step 7: Verify:** `pnpm -C examples/durable-agent build && pnpm -C examples/durable-agent test` → build + Tier 1 pass, Tier 2 skipped.

---

## Task 6: Whole-repo integration gate

- [ ] **Step 1:** From repo root run `pnpm -r build` then `pnpm -r test`. Fix any cross-package typecheck/DTO/index-export/test issues in place until both pass. Confirm Tier 2 `*.live.test.ts` are skipped (no `RUN_LIVE`).

---

## Self-review notes

- **Spec coverage:** design spec §2 Phase 2 → Tasks 2 (`tasks-http`), 3 (`tasks-email`), 4 (`tasks-agent`); §3 durable-agent example → Task 5; §5 per-package ADR for the agent loop → ADR-0012 (Task 1).
- **Locked decisions:** agent tools = durable Render subtasks (ToolBinding.run awaits a wrapped task); email = Resend + console fallback (cap with adapter seam); awaitReply/poll = poll-with-retry.
- **Durable wait / loop:** SDK 0.6.0 has no native sleep; `http.poll`/`email.awaitReply` throw-to-retry; `agent.loop` relies on subtask checkpoint replay for crash resume (ADR-0012).
- **Type consistency:** `loopImpl` deps (`step`, `tools`) and `ToolBinding` match across Task 4 and the Task 5 tests; `stepImpl` deps expose `complete` matching `tasks-llm`'s `completeImpl`/`CompleteResult`; example tool `run` signatures return `string` observations as the loop expects.
- **Parallelism (for ultramode):** Task 1 serial (ADR + scaffold + install). Tasks 2/3/4 independent → wave 1 parallel. Task 5 needs 4 (+notion/http) → wave 2. Task 6 final serial gate.
```
