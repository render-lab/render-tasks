# Catalog Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the dev-tools core of the workflow stdlib — ship `tasks-linear` and `tasks-stripe`, extend `tasks-github`/`tasks-slack` with their P1 tasks, add a two-tier test strategy, and land three new composed example workflows (dunning, error-to-linear, approval-gate).

**Architecture:** Each package follows the established one-task-per-file shape: a vendor-agnostic `*Port` interface (injected via `deps`, faked in tests), a lazily-constructed default port backed by the vendor SDK, a `*_RETRY` policy, JSON-only DTOs, and both `xImpl` (raw, deps-injectable) and `x` (wrapped `task(...)`) exported per operation. Examples compose these packages as thin workflow glue. Durable human-in-the-loop waits are implemented as **poll-with-retry** tasks (the task throws until the awaited condition is met; the baked-in durable retry re-runs it), because SDK 0.6.0 has no native sleep/await primitive.

**Tech Stack:** TypeScript (ESM/NodeNext), `@renderinc/sdk` 0.6.0 (pinned peer dep), pnpm workspaces, vitest, `@linear/sdk`, `stripe`, `@octokit/rest` (already used).

## Global Constraints

_Copied verbatim from AGENTS.md / the design spec. Every task's requirements implicitly include these._

- `@renderinc/sdk` is a **peer dependency pinned to exact `0.6.0`**; also a devDependency at `0.6.0`. Never a regular dependency.
- Task names are namespaced `namespace.taskName`; **one namespace per package; one task per file**.
- **Only JSON-serializable DTOs** cross a task boundary — never a vendor SDK object.
- **Export both** the wrapped `x` task and the raw `xImpl` (deps default to real ones) for every operation.
- **Every task ships a vendor-appropriate retry** in the package's `retry.ts`; vendor SDK retries are OFF.
- Credentials are read **lazily at first use, never at import**.
- New tasks must be re-exported from the package `index.ts` (otherwise they never register).
- New env vars go in the package README env contract AND the example `.env.example`.
- `pnpm -r build && pnpm -r test` must pass; tests need **no secrets, no network** (Tier 1). Live tests (Tier 2) are opt-in and never gate `pnpm -r test`.
- Node 18+, pnpm 10+. TypeScript strict (base config: `noUncheckedIndexedAccess`, `isolatedModules`, etc.).
- Template packages to mirror: **`tasks-slack`** (thin brand shape) and **`tasks-github`** (brand with a richer port). Match their file layout, `tsconfig.json` (extends `../../tsconfig.base.json`), `package.json`, and test style exactly.

---

## Task 1: Two-tier testing foundation (ADR-0010, ADR-0011, scripts)

**Files:**
- Create: `docs/adr/0010-two-tier-testing.md`
- Create: `docs/adr/0011-composition-tests-in-example-package.md`
- Modify: `docs/adr/README.md` (add two index rows)
- Modify: `AGENTS.md` (testing conventions + Commands section)
- Modify: `package.json` (root — add `test:live` script)

**Interfaces:**
- Produces: the convention every example test in Tasks 6–8 follows — Tier 1 files are `test/*.test.ts` (fakes, always run by `vitest run`); Tier 2 files are `test/*.live.test.ts`, guarded by `describe.skipIf(!process.env.RUN_LIVE)(...)`, run only by `test:live`. Root script `pnpm test:live` runs `pnpm -r --if-present test:live`.

- [ ] **Step 1: Write ADR-0010** (`docs/adr/0010-two-tier-testing.md`), copying the structure of an existing ADR. Context: the hard rule "tests need no secrets/no network" is right for CI but blocks pre-release smoke checks against real vendors. Decision: two tiers — (1) **composition/unit tests** (`*.test.ts`) run by default, no network/secrets, fakes injected at the vendor boundary; (2) **live integration tests** (`*.live.test.ts`) gated behind `RUN_LIVE=1` + real secrets, run via `test:live`, `describe.skipIf(!process.env.RUN_LIVE)`, and **never** gate `pnpm -r test`. Consequences: CI stays hermetic; a separate opt-in job runs live. Status: Accepted.

- [ ] **Step 2: Write ADR-0011** (`docs/adr/0011-composition-tests-in-example-package.md`). Decision: cross-package composition tests and their fakes live in the **example** package's `test/` dir that composes them (not a shared harness). A shared `packages/testkit` is deferred until duplication across examples is real (YAGNI). Status: Accepted.

- [ ] **Step 3: Add both ADRs to the index** (`docs/adr/README.md`) — one table row each, matching the existing row format.

- [ ] **Step 4: Update AGENTS.md** — in "Conventions", replace the single "Tests need no secrets" bullet's scope note with a short two-tier description pointing to ADR-0010; in "Commands", add `pnpm test:live` (opt-in, needs secrets). Keep it to a few lines.

- [ ] **Step 5: Add the root script.** In `package.json` scripts add:
```json
"test:live": "RUN_LIVE=1 pnpm -r --if-present test:live"
```

- [ ] **Step 6: Verify and commit.**
```bash
pnpm -r build && pnpm -r test
git add docs/adr AGENTS.md package.json
git commit -m "docs: add two-tier testing ADRs (0010, 0011) and test:live script"
```
Expected: build + test pass unchanged (no code touched yet).

---

## Task 2: `tasks-linear` package (brand)

**Files:**
- Create: `packages/tasks-linear/package.json`, `tsconfig.json`, `README.md`
- Create: `packages/tasks-linear/src/{types,client,retry,index}.ts`
- Create: `packages/tasks-linear/src/{createIssue,moveIssue,commentOnIssue,listCycleIssues,linkPR}.ts`
- Test: `packages/tasks-linear/test/{tasks,client}.test.ts`

**Interfaces:**
- Produces (task names): `linear.createIssue`, `linear.moveIssue`, `linear.commentOnIssue`, `linear.listCycleIssues`, `linear.linkPR`.
- Produces (port): `LinearPort` + `LinearDeps { linear: LinearPort }`, default `linearSdkPort()` (lazy `new LinearClient({ apiKey: process.env.LINEAR_API_KEY })`).
- Produces (DTOs) — all JSON-serializable:
```ts
// types.ts
export interface IssueRef { id: string; identifier: string; url: string; title: string; }
export interface CreateIssueInput { teamId: string; title: string; description?: string; assigneeId?: string; labelIds?: string[]; priority?: 0|1|2|3|4; }
export interface MoveIssueInput { issueId: string; stateId: string; }
export interface CommentInput { issueId: string; body: string; }
export interface CommentResult { commentId: string; issueId: string; url: string; }
export interface ListCycleIssuesInput { teamId: string; cycleId?: string; limit?: number; }   // omit cycleId => active cycle
export interface LinkPRInput { issueId: string; prUrl: string; title?: string; }
export interface LinkPRResult { issueId: string; attachmentId: string; url: string; }
```
- Consumes: nothing (leaf package).

- [ ] **Step 1: Scaffold the package** by mirroring `tasks-slack`. `package.json` name `@render-lab/tasks-linear`, version `0.1.0`, same scripts block, `peerDependencies`/`devDependencies` `@renderinc/sdk: "0.6.0"`, add regular dep `"@linear/sdk": "^40.0.0"`, and add a `test:live` script identical to `test` (`vitest run`) — Tier 2 lives in `*.live.test.ts`. Copy `tsconfig.json` verbatim.

- [ ] **Step 2: Write `retry.ts`.**
```ts
import type { Retry } from "@renderinc/sdk/workflows";
/** Linear GraphQL API — transient 5xx / rate limits. Backoff ~1s,2s,4s. */
export const LINEAR_RETRY: Retry = { maxRetries: 3, waitDurationMs: 1_000, backoffScaling: 2 };
```

- [ ] **Step 3: Write `types.ts`** with the DTOs from Interfaces above.

- [ ] **Step 4: Write `client.ts`** — define `LinearPort` (one method per task: `createIssue`, `moveIssue`, `commentOnIssue`, `listCycleIssues`, `linkPR`), `LinearDeps`, and `linearSdkPort()` that lazily constructs `LinearClient` and maps SDK results to the DTOs (never return an SDK object). Export `defaultDeps: LinearDeps = { linear: linearSdkPort() }`. Mirror `tasks-github/src/client.ts` lazy-construction pattern.

- [ ] **Step 5: Write the failing test for `createIssueImpl`** (`test/tasks.test.ts`), using a fake port:
```ts
import { describe, expect, it, vi } from "vitest";
import { createIssueImpl } from "../src/createIssue.js";
describe("createIssueImpl", () => {
  it("delegates to the port and returns the issue ref DTO", async () => {
    const createIssue = vi.fn(async () => ({ id: "iss_1", identifier: "ENG-1", url: "https://linear.app/x/ENG-1", title: "Boom" }));
    const res = await createIssueImpl({ teamId: "team_1", title: "Boom" }, { linear: { createIssue } } as any);
    expect(createIssue).toHaveBeenCalledWith({ teamId: "team_1", title: "Boom" });
    expect(res).toEqual({ id: "iss_1", identifier: "ENG-1", url: "https://linear.app/x/ENG-1", title: "Boom" });
  });
});
```

- [ ] **Step 6: Run it, verify it fails** (`pnpm -C packages/tasks-linear test`) — FAIL, module not found.

- [ ] **Step 7: Implement all five task files.** Each mirrors `tasks-github/src/applyLabels.ts`: `export async function xImpl(input, deps = defaultDeps)` calling the corresponding port method, returning a DTO; `export const x = task({ name: "linear.x", retry: LINEAR_RETRY }, xImpl)`. `listCycleIssuesImpl` returns `IssueRef[]`; `linkPRImpl` returns `LinkPRResult`.

- [ ] **Step 8: Write `index.ts`** re-exporting `./types`, the port symbols, `LINEAR_RETRY`, and each `x`/`xImpl` pair. Mirror `tasks-slack/src/index.ts`.

- [ ] **Step 9: Add one test per remaining impl** (moveIssue, commentOnIssue, listCycleIssues, linkPR) with fake ports asserting delegation + DTO mapping. Follow the Step 5 pattern.

- [ ] **Step 10: Write the README** with a one-line-per-task table and an **env contract** section: `LINEAR_API_KEY` (required; read lazily at first API call). Mirror `tasks-github/README.md` structure.

- [ ] **Step 11: Verify and commit.**
```bash
pnpm -C packages/tasks-linear build && pnpm -C packages/tasks-linear test
git add packages/tasks-linear && git commit -m "feat(tasks-linear): add linear.createIssue/moveIssue/commentOnIssue/listCycleIssues/linkPR"
```
Expected: build + tests pass.

---

## Task 3: `tasks-stripe` package (brand)

**Files:**
- Create: `packages/tasks-stripe/package.json`, `tsconfig.json`, `README.md`
- Create: `packages/tasks-stripe/src/{types,client,retry,index}.ts`
- Create: `packages/tasks-stripe/src/{getFailedInvoice,retryCharge,dunningStep,refund}.ts`
- Test: `packages/tasks-stripe/test/{tasks,dunning}.test.ts`

**Interfaces:**
- Produces (task names): `stripe.getFailedInvoice`, `stripe.retryCharge`, `stripe.dunningStep`, `stripe.refund`.
- Produces (port): `StripePort` + `StripeDeps { stripe: StripePort }`, default `stripeSdkPort()` (lazy `new Stripe(process.env.STRIPE_API_KEY!, { maxNetworkRetries: 0 })` — **vendor retries off** per Global Constraints).
- Produces (DTOs):
```ts
// types.ts
export interface InvoiceDTO { id: string; customerId: string; amountDue: number; currency: string; status: string; attemptCount: number; hostedInvoiceUrl?: string; }
export interface GetFailedInvoiceInput { invoiceId: string; }
export interface RetryChargeInput { invoiceId: string; }
export interface RetryChargeResult { invoiceId: string; status: string; paid: boolean; attemptCount: number; }
export type DunningOutcome = "recovered" | "retrying" | "exhausted";
export interface DunningStepInput { invoiceId: string; maxAttempts?: number; }   // default 4
export interface DunningStepResult { invoiceId: string; outcome: DunningOutcome; attemptCount: number; amountDue: number; currency: string; hostedInvoiceUrl?: string; }
export interface RefundInput { chargeId?: string; paymentIntentId?: string; amount?: number; reason?: "duplicate"|"fraudulent"|"requested_by_customer"; }
export interface RefundResult { refundId: string; status: string; amount: number; currency: string; }
```
- Consumes: nothing (leaf package).

- [ ] **Step 1: Scaffold the package** mirroring `tasks-slack` (see Task 2 Step 1). Name `@render-lab/tasks-stripe`; regular dep `"stripe": "^17.0.0"`; `test:live` script = `vitest run`.

- [ ] **Step 2: Write `retry.ts`.**
```ts
import type { Retry } from "@renderinc/sdk/workflows";
/** Stripe API — transient network/5xx and lock errors. Backoff ~2s,4s,8s. Vendor retries are OFF. */
export const STRIPE_RETRY: Retry = { maxRetries: 3, waitDurationMs: 2_000, backoffScaling: 2 };
```

- [ ] **Step 3: Write `types.ts`** with the DTOs above.

- [ ] **Step 4: Write `client.ts`** — `StripePort` with methods `getInvoice(id): Promise<InvoiceDTO>`, `payInvoice(id): Promise<InvoiceDTO>`, `createRefund(input): Promise<RefundResult>`. Lazy `stripeSdkPort()`; map Stripe objects to DTOs. `defaultDeps`.

- [ ] **Step 5: Write the failing test for `dunningStepImpl`** — the canonical durable-retry step. `test/dunning.test.ts`:
```ts
import { describe, expect, it, vi } from "vitest";
import { dunningStepImpl } from "../src/dunningStep.js";
const inv = (o: Partial<any> = {}) => ({ id: "in_1", customerId: "cus_1", amountDue: 5000, currency: "usd", status: "open", attemptCount: 1, ...o });
describe("dunningStepImpl", () => {
  it("returns 'recovered' when the retried payment succeeds", async () => {
    const port = { getInvoice: vi.fn(async () => inv()), payInvoice: vi.fn(async () => inv({ status: "paid", attemptCount: 2 })), createRefund: vi.fn() };
    const res = await dunningStepImpl({ invoiceId: "in_1" }, { stripe: port } as any);
    expect(res.outcome).toBe("recovered");
    expect(res.attemptCount).toBe(2);
  });
  it("returns 'exhausted' when attemptCount has reached maxAttempts and still unpaid", async () => {
    const port = { getInvoice: vi.fn(async () => inv({ attemptCount: 4 })), payInvoice: vi.fn(async () => inv({ status: "open", attemptCount: 4 })), createRefund: vi.fn() };
    const res = await dunningStepImpl({ invoiceId: "in_1", maxAttempts: 4 }, { stripe: port } as any);
    expect(res.outcome).toBe("exhausted");
  });
  it("returns 'retrying' when unpaid but attempts remain", async () => {
    const port = { getInvoice: vi.fn(async () => inv({ attemptCount: 1 })), payInvoice: vi.fn(async () => inv({ status: "open", attemptCount: 2 })), createRefund: vi.fn() };
    const res = await dunningStepImpl({ invoiceId: "in_1", maxAttempts: 4 }, { stripe: port } as any);
    expect(res.outcome).toBe("retrying");
  });
});
```

- [ ] **Step 6: Run it, verify it fails** (`pnpm -C packages/tasks-stripe test`).

- [ ] **Step 7: Implement the four task files.**
  - `getFailedInvoiceImpl` → `port.getInvoice`, returns `InvoiceDTO`.
  - `retryChargeImpl` → `port.payInvoice`, returns `RetryChargeResult` (`paid = status === "paid"`).
  - `dunningStepImpl` → get invoice, attempt `payInvoice`; map to `DunningOutcome` per the tests (`paid`→recovered; unpaid & `attemptCount >= maxAttempts`→exhausted; else retrying). `maxAttempts` default 4.
  - `refundImpl` → `port.createRefund`, returns `RefundResult`.
  Each exports `xImpl` + `x = task({ name: "stripe.x", retry: STRIPE_RETRY }, xImpl)`.

- [ ] **Step 8: Write `index.ts`** re-exporting types, port symbols, `STRIPE_RETRY`, and each pair.

- [ ] **Step 9: Add impl tests** for getFailedInvoice, retryCharge, refund (`test/tasks.test.ts`) with fake ports.

- [ ] **Step 10: Write the README** with the task table + env contract: `STRIPE_API_KEY` (required; lazy). Note vendor retries are disabled (`maxNetworkRetries: 0`) so the durable retry is the single source of truth.

- [ ] **Step 11: Verify and commit.**
```bash
pnpm -C packages/tasks-stripe build && pnpm -C packages/tasks-stripe test
git add packages/tasks-stripe && git commit -m "feat(tasks-stripe): add stripe.getFailedInvoice/retryCharge/dunningStep/refund"
```

---

## Task 4: Extend `tasks-github` (P1 tasks)

**Files:**
- Create: `packages/tasks-github/src/{openPR,reviewPR,mergeWhenGreen,dispatchWorkflow,searchCode}.ts`
- Modify: `packages/tasks-github/src/client.ts` (extend `GitHubPort` + `octokitPort`)
- Modify: `packages/tasks-github/src/types.ts` (add DTOs)
- Modify: `packages/tasks-github/src/index.ts` (re-export new pairs)
- Modify: `packages/tasks-github/README.md`
- Test: `packages/tasks-github/test/tasks.test.ts` (new file, or extend existing test dir)

**Interfaces:**
- Produces (task names): `github.openPR`, `github.reviewPR`, `github.mergeWhenGreen`, `github.dispatchWorkflow`, `github.searchCode`.
- Produces (DTOs — add to `types.ts`):
```ts
export interface OpenPRInput { repo: string; title: string; head: string; base: string; body?: string; draft?: boolean; }
export interface PullRequestDTO { number: number; url: string; state: string; merged: boolean; head: string; base: string; }
export interface ReviewPRInput { repo: string; number: number; event: "APPROVE"|"REQUEST_CHANGES"|"COMMENT"; body?: string; }
export interface ReviewResult { number: number; reviewId: number; event: string; }
export interface MergeWhenGreenInput { repo: string; number: number; method?: "merge"|"squash"|"rebase"; }
export interface MergeResult { number: number; merged: boolean; state: string; sha?: string; }   // throws-to-retry while checks pending
export interface DispatchWorkflowInput { repo: string; workflowId: string; ref: string; inputs?: Record<string, string>; }
export interface DispatchResult { workflowId: string; ref: string; dispatched: boolean; }
export interface SearchCodeInput { query: string; limit?: number; }
export interface CodeHitDTO { repo: string; path: string; url: string; }
```
- Consumes: existing `parseRepo`, `GitHubDeps`, `GITHUB_RETRY`.

- [ ] **Step 1: Extend `GitHubPort`** in `client.ts` with: `openPR`, `reviewPR`, `getPRChecksState` (returns `"green"|"pending"|"failing"`), `mergePR`, `dispatchWorkflow`, `searchCode` — each returning DTOs or primitives. Implement them in `octokitPort()` against the corresponding Octokit endpoints (`pulls.create`, `pulls.createReview`, `checks.listForRef`/`repos.getCombinedStatusForRef`, `pulls.merge`, `actions.createWorkflowDispatch`, `search.code`). Map to DTOs.

- [ ] **Step 2: Add the DTOs** to `types.ts` (above).

- [ ] **Step 3: Write the failing test for `mergeWhenGreenImpl`** — the poll-with-retry writer:
```ts
import { describe, expect, it, vi } from "vitest";
import { mergeWhenGreenImpl } from "../src/mergeWhenGreen.js";
describe("mergeWhenGreenImpl", () => {
  it("throws (to trigger durable retry) while checks are pending", async () => {
    const port = { getPRChecksState: vi.fn(async () => "pending"), mergePR: vi.fn() } as any;
    await expect(mergeWhenGreenImpl({ repo: "o/r", number: 7 }, { github: port })).rejects.toThrow(/pending/i);
    expect(port.mergePR).not.toHaveBeenCalled();
  });
  it("merges when checks are green", async () => {
    const port = { getPRChecksState: vi.fn(async () => "green"), mergePR: vi.fn(async () => ({ number: 7, merged: true, state: "closed", sha: "abc" })) } as any;
    const res = await mergeWhenGreenImpl({ repo: "o/r", number: 7 }, { github: port });
    expect(res).toEqual({ number: 7, merged: true, state: "closed", sha: "abc" });
  });
  it("throws on failing checks so a human is alerted (no silent merge)", async () => {
    const port = { getPRChecksState: vi.fn(async () => "failing"), mergePR: vi.fn() } as any;
    await expect(mergeWhenGreenImpl({ repo: "o/r", number: 7 }, { github: port })).rejects.toThrow(/failing/i);
  });
});
```

- [ ] **Step 4: Run it, verify it fails.**

- [ ] **Step 5: Implement the five task files.** Each mirrors `applyLabels.ts` (`parseRepo(input.repo)` where a repo is given). `mergeWhenGreenImpl`: read `getPRChecksState`; if `"green"` call `mergePR`; if `"pending"` throw `new Error("PR #N checks pending")`; if `"failing"` throw `new Error("PR #N checks failing")`. Wrap each with `task({ name: "github.x", retry: GITHUB_RETRY }, xImpl)`.

- [ ] **Step 6: Re-export** all five `x`/`xImpl` pairs from `index.ts`.

- [ ] **Step 7: Add impl tests** for openPR, reviewPR, dispatchWorkflow, searchCode with fake ports.

- [ ] **Step 8: Update README** task table with the five new tasks; note `GITHUB_TOKEN` is now required for the write tasks (openPR/reviewPR/merge/dispatch) though reads stay unauthenticated.

- [ ] **Step 9: Verify and commit.**
```bash
pnpm -C packages/tasks-github build && pnpm -C packages/tasks-github test
git add packages/tasks-github && git commit -m "feat(tasks-github): add openPR/reviewPR/mergeWhenGreen/dispatchWorkflow/searchCode"
```

---

## Task 5: Extend `tasks-slack` (P1 tasks incl. durable `awaitReaction`)

**Files:**
- Create: `packages/tasks-slack/src/{openThread,updateMessage,awaitReaction,uploadFile}.ts`
- Modify: `packages/tasks-slack/src/client.ts` (add a Web API port surface)
- Modify: `packages/tasks-slack/src/types.ts`, `index.ts`, `README.md`
- Test: `packages/tasks-slack/test/webapi.test.ts`

**Interfaces:**
- Produces (task names): `slack.openThread`, `slack.updateMessage`, `slack.awaitReaction`, `slack.uploadFile`.
- Produces: these tasks need the **Slack Web API** (a bot token), not just the incoming webhook. Add a `SlackWebPort` with methods `postThreaded`, `update`, `getReactions(channel, ts)`, `uploadFile`; default `webApiPort()` reads `SLACK_BOT_TOKEN` lazily and calls `https://slack.com/api/*` via `fetch`. Extend `SlackDeps` to `{ slack: SlackPort; web?: SlackWebPort }` (keep `slack` for the existing `postMessage`; the new tasks use `web`). If `SLACK_BOT_TOKEN` is unset, `webApiPort()` throws a clear error on first call (fail-close per ADR-0007).
- Produces (DTOs):
```ts
export interface OpenThreadInput { channel: string; text: string; }
export interface ThreadRef { channel: string; ts: string; }
export interface UpdateMessageInput { channel: string; ts: string; text: string; blocks?: SlackBlock[]; }
export interface AwaitReactionInput { channel: string; ts: string; emoji?: string; }   // any reaction if emoji omitted
export interface ReactionResult { channel: string; ts: string; emoji: string; users: string[]; }
export interface UploadFileInput { channel: string; filename: string; content: string; title?: string; threadTs?: string; }
export interface UploadFileResult { fileId: string; permalink?: string; }
```
- Consumes: existing `SlackBlock`, `SLACK_RETRY`.

- [ ] **Step 1: Add `AWAIT_RETRY`** to `retry.ts` — a long poll for durable human waits:
```ts
/** Durable "wait until a human reacts" — poll ~every 10s for up to ~1h. */
export const AWAIT_RETRY: Retry = { maxRetries: 360, waitDurationMs: 10_000, backoffScaling: 1 };
```

- [ ] **Step 2: Add the `SlackWebPort`** interface, `webApiPort()` (lazy `SLACK_BOT_TOKEN`, `fetch` to `chat.postMessage`, `chat.update`, `reactions.get`, `files.upload`/`files.completeUploadExternal`), and extend `SlackDeps`/`defaultDeps` (`web: webApiPort()`). Map responses to DTOs; throw on `{ ok: false }` so the durable retry fires.

- [ ] **Step 3: Write the failing test for `awaitReactionImpl`** — the durable wait:
```ts
import { describe, expect, it, vi } from "vitest";
import { awaitReactionImpl } from "../src/awaitReaction.js";
describe("awaitReactionImpl", () => {
  it("throws (to retry) when no matching reaction is present yet", async () => {
    const web = { getReactions: vi.fn(async () => [] as Array<{ name: string; users: string[] }>) } as any;
    await expect(awaitReactionImpl({ channel: "C1", ts: "1.1", emoji: "white_check_mark" }, { slack: { post: async () => true }, web }))
      .rejects.toThrow(/no .*reaction/i);
  });
  it("returns the reaction when a matching emoji is present", async () => {
    const web = { getReactions: vi.fn(async () => [{ name: "white_check_mark", users: ["U1"] }]) } as any;
    const res = await awaitReactionImpl({ channel: "C1", ts: "1.1", emoji: "white_check_mark" }, { slack: { post: async () => true }, web });
    expect(res).toEqual({ channel: "C1", ts: "1.1", emoji: "white_check_mark", users: ["U1"] });
  });
});
```

- [ ] **Step 4: Run it, verify it fails.**

- [ ] **Step 5: Implement the four task files.**
  - `openThreadImpl` → `web.postThreaded`, returns `ThreadRef`.
  - `updateMessageImpl` → `web.update`.
  - `awaitReactionImpl` → `web.getReactions`; find reaction matching `emoji` (or any if omitted); if none, `throw new Error("No matching reaction yet")`; else return `ReactionResult`. Wrap with `task({ name: "slack.awaitReaction", retry: AWAIT_RETRY }, ...)`.
  - `uploadFileImpl` → `web.uploadFile`.
  Other three use `SLACK_RETRY`.

- [ ] **Step 6: Re-export** the four pairs, `AWAIT_RETRY`, and the `SlackWebPort`/`webApiPort` symbols from `index.ts`.

- [ ] **Step 7: Add impl tests** for openThread, updateMessage, uploadFile with fake `web` ports.

- [ ] **Step 8: Update README** — task table + env contract: `SLACK_BOT_TOKEN` (required for the Web API tasks; `SLACK_WEBHOOK_URL` still drives `postMessage`).

- [ ] **Step 9: Verify and commit.**
```bash
pnpm -C packages/tasks-slack build && pnpm -C packages/tasks-slack test
git add packages/tasks-slack && git commit -m "feat(tasks-slack): add openThread/updateMessage/awaitReaction/uploadFile (Web API)"
```

---

## Task 6: `examples/dunning` (stripe + slack) + composition tests

**Files:**
- Create: `examples/dunning/package.json`, `tsconfig.json`, `README.md`, `.env.example`
- Create: `examples/dunning/src/{main,config,dunning,cron-trigger}.ts`
- Test: `examples/dunning/test/dunning.test.ts` (Tier 1), `examples/dunning/test/dunning.live.test.ts` (Tier 2)

**Interfaces:**
- Consumes: `@render-lab/tasks-stripe` (`getFailedInvoice`, `dunningStep`), `@render-lab/tasks-slack` (`postMessage`), `@render-lab/triggers`.
- Produces: workflow `dunning.runDunning` returning `{ invoiceId, outcome, attemptCount, alerted }`.

- [ ] **Step 1: Scaffold** by mirroring `examples/issue-triage` (package.json scripts, tsconfig, `main.ts` importing the workflow + a `ping` task, `config.ts` resolving env/overrides, `cron-trigger.ts`). Deps: the two `tasks-*` packages (`workspace:*`), `@render-lab/triggers`, `@renderinc/sdk` `0.6.0`. Add `test`/`test:live` scripts (`vitest run` / `vitest run`), and vitest devDep.

- [ ] **Step 2: Write `dunning.ts`** — `task({ name: "dunning.runDunning" }, async (input) => {...})`: `getFailedInvoice` → `dunningStep` → `postMessage` a Slack alert whose text/severity depends on `outcome` (recovered/retrying/exhausted). Follow `triage.ts` glue style; dry-run-free (it reads + alerts).

- [ ] **Step 3: Write the Tier 1 composition test** (`test/dunning.test.ts`) — import the **impls** (`dunningStepImpl`, `postMessageImpl`) wired together with fake ports; assert an `exhausted` invoice produces a Slack alert containing "exhausted". No network/secrets. Example:
```ts
import { describe, expect, it, vi } from "vitest";
import { dunningStepImpl } from "@render-lab/tasks-stripe";
import { postMessageImpl } from "@render-lab/tasks-slack";
describe("dunning composition", () => {
  it("alerts Slack when dunning is exhausted", async () => {
    const stripe = { getInvoice: async () => ({ id:"in_1", customerId:"cus_1", amountDue:5000, currency:"usd", status:"open", attemptCount:4 }),
                     payInvoice: async () => ({ id:"in_1", customerId:"cus_1", amountDue:5000, currency:"usd", status:"open", attemptCount:4 }), createRefund: vi.fn() };
    const step = await dunningStepImpl({ invoiceId: "in_1", maxAttempts: 4 }, { stripe } as any);
    const post = vi.fn(async () => true);
    await postMessageImpl({ text: `Dunning ${step.outcome} for ${step.invoiceId}` }, { slack: { post } });
    expect(step.outcome).toBe("exhausted");
    expect(post.mock.calls[0]![0].text).toMatch(/exhausted/);
  });
});
```

- [ ] **Step 4: Write the Tier 2 live test** (`test/dunning.live.test.ts`) guarded by `describe.skipIf(!process.env.RUN_LIVE)` — calls the real workflow against a Stripe **test-mode** invoice id from env; skipped unless `RUN_LIVE=1`.

- [ ] **Step 5: Write README + `.env.example`** — derive env from stripe + slack contracts (`STRIPE_API_KEY`, `SLACK_WEBHOOK_URL`, `DUNNING_INVOICE_ID`, optional `RUN_LIVE`).

- [ ] **Step 6: Verify and commit.**
```bash
pnpm install && pnpm -C examples/dunning build && pnpm -C examples/dunning test
git add examples/dunning && git commit -m "feat(examples): add dunning demo (stripe + slack) with two-tier tests"
```

---

## Task 7: `examples/error-to-linear` (llm + linear + slack) + composition tests

**Files:**
- Create: `examples/error-to-linear/package.json`, `tsconfig.json`, `README.md`, `.env.example`
- Create: `examples/error-to-linear/src/{main,config,triage,cron-trigger}.ts`
- Test: `examples/error-to-linear/test/triage.test.ts` (Tier 1), `.../triage.live.test.ts` (Tier 2)

**Interfaces:**
- Consumes: `@render-lab/tasks-llm` (`classify`), `@render-lab/tasks-linear` (`createIssue`), `@render-lab/tasks-slack` (`postMessage`), `@render-lab/triggers`.
- Produces: workflow `errorToLinear.run` returning `{ classified, issue: IssueRef, alerted }`.

- [ ] **Step 1: Scaffold** mirroring `examples/issue-triage` (deps: tasks-llm, tasks-linear, tasks-slack, triggers). Add test/test:live + vitest.

- [ ] **Step 2: Write `triage.ts`** — `task({ name: "errorToLinear.run" }, async (input) => {...})`: `classify` the error text against a small label taxonomy → map to a `teamId` (from config) → `createIssue` with title/description/labels → `postMessage` linking the new issue's `url`. Reuses `tasks-llm` untouched (the "third reuse" proof — note this in the README).

- [ ] **Step 3: Write the Tier 1 composition test** — wire `classifyImpl` (fake LLM port) → `createIssueImpl` (fake Linear port) → `postMessageImpl` (fake Slack port); assert the created issue's `url` appears in the Slack message text. Mirror the `tasks-llm` fake-port style used in its existing tests.

- [ ] **Step 4: Write the Tier 2 live test** guarded by `describe.skipIf(!process.env.RUN_LIVE)`.

- [ ] **Step 5: README + `.env.example`** — env from llm + linear + slack (`ANTHROPIC_API_KEY`/`LLM_MODEL`, `LINEAR_API_KEY`, `LINEAR_TEAM_ID`, `SLACK_WEBHOOK_URL`).

- [ ] **Step 6: Verify and commit.**
```bash
pnpm install && pnpm -C examples/error-to-linear build && pnpm -C examples/error-to-linear test
git add examples/error-to-linear && git commit -m "feat(examples): add error-to-linear demo (llm + linear + slack)"
```

---

## Task 8: `examples/approval-gate` (slack.awaitReaction) + composition tests

**Files:**
- Create: `examples/approval-gate/package.json`, `tsconfig.json`, `README.md`, `.env.example`
- Create: `examples/approval-gate/src/{main,config,approval,cron-trigger}.ts`
- Test: `examples/approval-gate/test/approval.test.ts` (Tier 1), `.../approval.live.test.ts` (Tier 2)

**Interfaces:**
- Consumes: `@render-lab/tasks-slack` (`openThread`, `awaitReaction`, `postMessage`), `@render-lab/triggers`.
- Produces: workflow `approval.runApproval` returning `{ approved: boolean; approvers: string[] }`.

- [ ] **Step 1: Scaffold** mirroring `examples/issue-triage` (deps: tasks-slack, triggers). Add test/test:live + vitest.

- [ ] **Step 2: Write `approval.ts`** — `task({ name: "approval.runApproval" }, async (input) => {...})`: `openThread` posting the request → `awaitReaction` (emoji `white_check_mark`) which **durably blocks** until a human reacts (poll-with-retry) → on resolution `postMessage` the outcome. Add a README note: the run parks on `awaitReaction` across restarts — the durable wait, made concrete.

- [ ] **Step 3: Write the Tier 1 composition test** — wire `openThreadImpl` + `awaitReactionImpl` with a fake `web` port that returns `[]` first (assert it throws → would retry) then a matching reaction (assert it resolves with the approver). Demonstrates the poll-until-approved contract without network.

- [ ] **Step 4: Write the Tier 2 live test** guarded by `describe.skipIf(!process.env.RUN_LIVE)` — posts to a real channel and polls (bounded) for a reaction; skipped by default.

- [ ] **Step 5: README + `.env.example`** — env: `SLACK_BOT_TOKEN` (Web API), `SLACK_CHANNEL`, optional `SLACK_WEBHOOK_URL`.

- [ ] **Step 6: Final verify and commit.**
```bash
pnpm install && pnpm -r build && pnpm -r test
git add examples/approval-gate && git commit -m "feat(examples): add approval-gate demo (durable slack.awaitReaction)"
```
Expected: whole monorepo builds and all Tier 1 tests pass.

---

## Self-review notes

- **Spec coverage:** design spec §2 Phase 1 → Tasks 2–5; §3 examples (dunning/error-to-linear/approval-gate) → Tasks 6–8 (durable-agent is Phase 2, excluded); §4 two-tier tests → Task 1 + Tier 1/Tier 2 files in Tasks 6–8; §5 ADR-0010/0011 → Task 1.
- **Durable wait:** SDK 0.6.0 has no native sleep/await; `awaitReaction`/`mergeWhenGreen` use throw-to-retry with a dedicated `AWAIT_RETRY`/`GITHUB_RETRY` policy. Documented in each task.
- **Type consistency:** DTO names in example tasks (6–8) reference exactly the types/impls defined in Tasks 2–5 (`dunningStepImpl`, `createIssueImpl`, `awaitReactionImpl`, `IssueRef`, `DunningStepResult`).
- **Parallelism (for ultramode):** Tasks 1–5 are independent (wave 1). Tasks 6 (needs 3), 7 (needs 2), 8 (needs 5) are wave 2. A final `pnpm -r build && pnpm -r test` gate runs after all.
```
