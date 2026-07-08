# Catalog Phase 3 (Slice C — Vendor Brand Packages, batch 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship 7 more vendor **brand** packages — `tasks-shopify`, `tasks-gitlab`, `tasks-figma`, `tasks-cloudflare`, `tasks-gmail`, `tasks-gcal`, `tasks-gdrive` — plus two composition demos: **meeting-prep** (Gmail→llm→Drive→Calendar) and **order-ops** (Shopify→email→Slack). Salesforce and Vercel are intentionally excluded.

**Architecture:** Identical brand-package contract as the previous vendor batch (`tasks-sentry`/`tasks-jira`/etc.): a vendor `*Port` injected via `deps` (faked in tests), a lazily-constructed default port, `*Impl` + wrapped `task`, JSON DTOs, baked-in retry, lazy credential reads. **All seven default ports are `fetch`-based** (mirror `tasks-slack`'s `FetchLike` injection + `tasks-sentry`'s bearer/base-URL port). Google packages (gmail/gcal/gdrive) take a pre-issued OAuth access token from env (`GOOGLE_ACCESS_TOKEN`) — OAuth token acquisition is out of scope for the POC and documented as such.

**Tech Stack:** TypeScript (ESM/NodeNext), `@renderinc/sdk` 0.6.0 (pinned peer dep), pnpm workspaces, vitest. No vendor SDK deps — all via global `fetch`.

## Global Constraints

_Copied verbatim from AGENTS.md. Every task's requirements implicitly include these._

- `@renderinc/sdk` is a **peer dependency pinned to exact `0.6.0`**; also devDependency `0.6.0`. Never a regular dependency.
- Namespaced task names `namespace.taskName`; **one namespace per package; one task per file**.
- **Only JSON-serializable DTOs** cross a task boundary — never a vendor object.
- **Export both** wrapped `x` + raw `xImpl` (deps default to real) per operation.
- **Vendor-appropriate retry** in `retry.ts`; vendor retries OFF.
- Credentials read **lazily at first use, never at import**; missing credential throws a clear, named error at first call.
- New tasks re-exported from `index.ts` (else they never register).
- New env vars in each package README env contract AND each example `.env.example`.
- **Two-tier tests** (ADR-0010): Tier 1 `*.test.ts` hermetic (fakes at the port boundary), gates `pnpm -r test`; Tier 2 `*.live.test.ts` guarded `describe.skipIf(!process.env.RUN_LIVE)`, run only via `pnpm test:live`.
- Node 18+, pnpm 10+. TS strict base config.

## Shared brand-package recipe (applies to Tasks 1–7)

Mirror **`packages/tasks-sentry`** (the closest already-shipped `fetch`-backed brand template). Identical layout:

```
packages/tasks-<vendor>/
  package.json, tsconfig.json   # ALREADY SCAFFOLDED + installed by the orchestrator before this workflow — do NOT recreate
  README.md                     # task table + lazy env contract
  src/{types,client,retry,index}.ts + one <task>.ts per task
  test/tasks.test.ts            # write the specified failing test FIRST, then implement
```

Per-task recipe (mirror `tasks-sentry/src/listNewErrors.ts`):
```ts
export async function <op>Impl(input: <Op>Input, deps: <Vendor>Deps = defaultDeps): Promise<<Op>Result> {
  return deps.<vendor>.<portMethod>(/* mapped args */);   // impl maps HTTP JSON → DTO
}
export const <op> = task({ name: "<ns>.<op>", retry: <VENDOR>_RETRY }, <op>Impl);
```
`fetch` port mirrors `tasks-sentry`'s: `{ fetchImpl?, env? }`, lazy token from `env`, base URL from env/const, throw on `!res.ok` so the durable retry fires. Tests inject a fake port — never hit the network. Each `<VENDOR>_RETRY = { maxRetries: 3, waitDurationMs: 1000, backoffScaling: 2 }` unless noted.

---

## Task 1: `tasks-shopify` (brand)

`fetch`-backed. Env: `SHOPIFY_STORE` (e.g. `acme.myshopify.com`), `SHOPIFY_ACCESS_TOKEN` (Admin API, header `X-Shopify-Access-Token`). Base `https://<store>/admin/api/2024-10`.

- Port `ShopifyPort { getOrder(id): Promise<Order>; listOrders(status, limit): Promise<Order[]>; fulfillOrder(id, trackingNumber?): Promise<{ fulfillmentId: string; status: string }>; adjustInventory(inventoryItemId, locationId, delta): Promise<{ available: number }> }`.
- DTOs + tasks:
```ts
export interface OrderLineItem { id: string; title: string; quantity: number; sku: string | null; }
export interface Order { id: string; name: string; email: string | null; financialStatus: string; fulfillmentStatus: string | null; totalPrice: string; currency: string; lineItems: OrderLineItem[]; }
export interface GetOrderInput { orderId: string; }
export interface ListOrdersInput { status?: string; limit?: number; }        // default status "any", limit 20
export interface FulfillOrderInput { orderId: string; trackingNumber?: string; }
export interface FulfillResult { orderId: string; fulfillmentId: string; status: string; }
export interface UpdateInventoryInput { inventoryItemId: string; locationId: string; delta: number; }
export interface UpdateInventoryResult { inventoryItemId: string; available: number; }
```
- Tasks (files): `getOrder`→`Order`; `listOrders`→`Order[]`; `fulfillOrder`→`FulfillResult`; `updateInventory`→`UpdateInventoryResult`. `SHOPIFY_RETRY` default.
- [ ] **Failing test first** for `getOrderImpl` (fake port returns an order w/ line items; assert DTO passthrough). Implement `retry.ts`, `types.ts`, `client.ts` (fetch port), 4 task files, `index.ts`, `test/tasks.test.ts` (one per impl), `README.md`. Verify `pnpm -C packages/tasks-shopify build && test`.

---

## Task 2: `tasks-gitlab` (brand)

`fetch`-backed. Env: `GITLAB_TOKEN` (header `PRIVATE-TOKEN`), `GITLAB_URL` (default `https://gitlab.com`). Base `${GITLAB_URL}/api/v4`. Project id is URL-encoded `group/name` or numeric.

- Port `GitLabPort { listMergeRequests(project, state, limit): Promise<MergeRequest[]>; getMrChecksState(project, iid): Promise<"green"|"pending"|"failing">; mergeMr(project, iid): Promise<MergeResult>; createIssue(project, fields): Promise<{ iid: number; webUrl: string }>; comment(project, kind, iid, body): Promise<{ id: number }> }`.
- DTOs + tasks:
```ts
export interface MergeRequest { iid: number; title: string; state: string; webUrl: string; sourceBranch: string; targetBranch: string; }
export interface ListMergeRequestsInput { project: string; state?: "opened"|"merged"|"closed"; limit?: number; }
export interface MergeWhenGreenInput { project: string; iid: number; }
export interface MergeResult { iid: number; merged: boolean; state: string; }
export interface CreateIssueInput { project: string; title: string; description?: string; labels?: string[]; }
export interface CreateIssueResult { iid: number; url: string; }
export interface CommentInput { project: string; iid: number; body: string; kind?: "issue"|"merge_request"; }   // default "issue"
export interface CommentResult { iid: number; noteId: number; }
```
- Tasks: `listMergeRequests`→`MergeRequest[]`; `mergeWhenGreen` (poll-with-retry: read `getMrChecksState`; green→`mergeMr`; pending→throw "pending"; failing→throw "failing", so no silent merge) → `MergeResult`; `createIssue`→`CreateIssueResult`; `comment`→`CommentResult`. `GITLAB_RETRY` default.
- [ ] **Failing test first** for `mergeWhenGreenImpl` (3 cases: pending→throws, failing→throws, green→merges — mirror `tasks-github`'s `mergeWhenGreen` test). Implement all four + files + README. Verify build+test.

---

## Task 3: `tasks-figma` (brand)

`fetch`-backed. Env: `FIGMA_TOKEN` (header `X-Figma-Token`). Base `https://api.figma.com/v1`.

- Port `FigmaPort { getFile(fileKey): Promise<FigmaFile>; exportImage(fileKey, nodeId, format, scale): Promise<{ url: string }>; listComments(fileKey): Promise<FigmaComment[]> }`.
- DTOs + tasks:
```ts
export interface FigmaFile { name: string; lastModified: string; version: string; documentName: string; }
export interface GetFileInput { fileKey: string; }
export interface ExportFrameInput { fileKey: string; nodeId: string; format?: "png"|"svg"|"jpg"|"pdf"; scale?: number; }  // default png, 1
export interface ExportFrameResult { nodeId: string; url: string; format: string; }
export interface ListCommentsInput { fileKey: string; }
export interface FigmaComment { id: string; message: string; user: string; createdAt: string; resolved: boolean; }
```
- Tasks: `getFile`→`FigmaFile`; `exportFrame` (GET `/images/{fileKey}?ids=&format=&scale=`, pull the node's url) →`ExportFrameResult`; `listComments`→`FigmaComment[]`. `FIGMA_RETRY` default.
- [ ] **Failing test first** for `exportFrameImpl` (fake port returns a url; assert format/scale defaults + DTO). Implement + files + README. Verify build+test.

---

## Task 4: `tasks-cloudflare` (brand)

`fetch`-backed. Env: `CLOUDFLARE_API_TOKEN` (Bearer), `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID` (per-task where relevant). Base `https://api.cloudflare.com/client/v4`.

- Port `CloudflarePort { purgeCache(zoneId, opts): Promise<void>; upsertDnsRecord(zoneId, rec): Promise<{ id: string }>; deployWorker(accountId, name, script): Promise<{ id: string }> }`.
- DTOs + tasks:
```ts
export interface PurgeCacheInput { zoneId?: string; everything?: boolean; files?: string[]; }   // zoneId defaults to CLOUDFLARE_ZONE_ID
export interface PurgeCacheResult { zoneId: string; purged: boolean; }
export interface DnsUpsertInput { zoneId?: string; type: "A"|"AAAA"|"CNAME"|"TXT"|"MX"; name: string; content: string; ttl?: number; proxied?: boolean; }
export interface DnsUpsertResult { recordId: string; name: string; }
export interface DeployWorkerInput { accountId?: string; scriptName: string; script: string; }   // accountId defaults to CLOUDFLARE_ACCOUNT_ID
export interface DeployWorkerResult { scriptName: string; deployed: boolean; }
```
- Tasks: `purgeCache` (POST `/zones/{zone}/purge_cache`) →`PurgeCacheResult`; `dnsUpsert` (find by name+type then PUT/POST `/zones/{zone}/dns_records`) →`DnsUpsertResult`; `deployWorker` (PUT `/accounts/{acct}/workers/scripts/{name}`) →`DeployWorkerResult`. Cloudflare returns `{ success, result, errors }` — throw when `success` is false so the retry fires. `CLOUDFLARE_RETRY` default.
- [ ] **Failing test first** for `purgeCacheImpl` (fake port; assert zoneId default from env-less fake + purged=true). Implement + files + README. Verify build+test.

---

## Task 5: `tasks-gmail` (brand)

`fetch`-backed, Google OAuth access token. Env: `GOOGLE_ACCESS_TOKEN` (Bearer). Base `https://gmail.googleapis.com/gmail/v1/users/me`.

- Port `GmailPort { search(query, limit): Promise<GmailMessage[]>; getMessage(id): Promise<GmailMessage>; createDraft(to, subject, body): Promise<{ id: string }>; send(to, subject, body): Promise<{ id: string }>; modifyLabels(id, add, remove): Promise<void> }`.
- DTOs + tasks:
```ts
export interface GmailMessage { id: string; threadId: string; from: string; subject: string; snippet: string; date: string; }
export interface SearchInput { query: string; limit?: number; }        // Gmail search syntax; default limit 20
export interface DraftInput { to: string; subject: string; body: string; }
export interface DraftResult { draftId: string; }
export interface SendInput { to: string; subject: string; body: string; }
export interface SendResult { messageId: string; }
export interface LabelInput { messageId: string; addLabels?: string[]; removeLabels?: string[]; }
export interface LabelResult { messageId: string; }
```
- Tasks: `search`→`GmailMessage[]` (GET `/messages?q=`, then batch-get metadata/headers — keep it simple: list ids then getMessage each up to limit); `draft` (POST `/drafts`, base64url raw RFC822) →`DraftResult`; `label` (POST `/messages/{id}/modify`) →`LabelResult`; `send` (POST `/messages/send`) →`SendResult`. `GMAIL_RETRY` default.
- [ ] **Failing test first** for `searchImpl` (fake port returns messages; assert query/limit reach the port + DTO). Implement + files + README (note OAuth token is provided out-of-band). Verify build+test.

---

## Task 6: `tasks-gcal` (brand)

`fetch`-backed, Google OAuth access token. Env: `GOOGLE_ACCESS_TOKEN`, `GCAL_CALENDAR_ID` (default `primary`). Base `https://www.googleapis.com/calendar/v3`.

- Port `GcalPort { listEvents(calendarId, timeMin, timeMax, limit): Promise<CalEvent[]>; createEvent(calendarId, ev): Promise<CalEvent>; respond(calendarId, eventId, response): Promise<void> }`.
- DTOs + tasks:
```ts
export interface CalEvent { id: string; summary: string; start: string; end: string; htmlLink: string; attendees: string[]; }
export interface ListEventsInput { calendarId?: string; timeMin?: string; timeMax?: string; limit?: number; }
export interface CreateEventInput { calendarId?: string; summary: string; start: string; end: string; description?: string; attendees?: string[]; }
export interface SuggestTimeInput { calendarId?: string; durationMinutes: number; withinDays?: number; }   // default withinDays 7
export interface SuggestTimeResult { start: string; end: string; }
export interface RespondInput { calendarId?: string; eventId: string; response: "accepted"|"declined"|"tentative"; }
export interface RespondResult { eventId: string; response: string; }
```
- Tasks: `createEvent` (POST `/calendars/{cal}/events`) →`CalEvent`; `suggestTime` (list events in window via port, find the first free `durationMinutes` slot in working hours — pure slot-finding helper `firstFreeSlot(busy, ...)` is unit-testable) →`SuggestTimeResult`; `respond` (PATCH the attendee's `responseStatus`) →`RespondResult`; `listEvents`→`CalEvent[]`. `GCAL_RETRY` default.
- [ ] **Failing test first** for the pure `firstFreeSlot` helper (given busy intervals + duration, returns the first gap) AND `createEventImpl` delegation. Implement + files + README. Verify build+test.

---

## Task 7: `tasks-gdrive` (brand)

`fetch`-backed, Google OAuth access token. Env: `GOOGLE_ACCESS_TOKEN`. Base `https://www.googleapis.com/drive/v3` (+ upload endpoint `https://www.googleapis.com/upload/drive/v3/files`).

- Port `DrivePort { upload(name, content, mimeType, parentId?): Promise<{ id: string; webViewLink: string }>; search(query, limit): Promise<DriveFile[]>; export(fileId, mimeType): Promise<{ content: string }> }`.
- DTOs + tasks:
```ts
export interface DriveFile { id: string; name: string; mimeType: string; webViewLink: string; }
export interface UploadInput { name: string; content: string; mimeType?: string; parentId?: string; }   // default mimeType text/plain
export interface UploadResult { fileId: string; webViewLink: string; }
export interface SearchInput { query: string; limit?: number; }
export interface ExportInput { fileId: string; mimeType: string; }   // e.g. export a Doc to text/markdown or text/plain
export interface ExportResult { fileId: string; content: string; }
```
- Tasks: `upload` (multipart upload, `uploadType=multipart`) →`UploadResult`; `search` (GET `/files?q=`) →`DriveFile[]`; `export` (GET `/files/{id}/export?mimeType=`) →`ExportResult`. `GDRIVE_RETRY` default.
- [ ] **Failing test first** for `uploadImpl` (fake port; assert name/mimeType default + DTO). Implement + files + README. Verify build+test.

---

## Task 8: `examples/meeting-prep` (gmail + llm + gdrive + gcal)

Mirror `examples/issue-triage`. Workflow `meetingPrep.run(input)`:
1. `gmail.search({ query, limit })` for recent threads matching a topic.
2. `llm.summarize` the message snippets into a one-paragraph prep brief.
3. `gdrive.upload({ name, content: brief, mimeType: "text/plain" })` → get `webViewLink`.
4. `gcal.createEvent({ summary, start, end, description: <brief + drive link> })` (times from input, or `gcal.suggestTime` for a slot).
Return `{ threads, briefFileId, eventId, alerted: false }`.

- [ ] Write `pipeline.ts`, `config.ts`, `main.ts`, `cron-trigger.ts` (mirror issue-triage).
- [ ] **Tier 1 composition test** (`test/meeting-prep.test.ts`): wire `searchImpl` (fake Gmail → 2 messages), `summarizeImpl` (fake llm), `uploadImpl` (fake Drive → webViewLink), `createEventImpl` (fake Gcal) — assert the brief is uploaded and the created event description contains the Drive link. No network/secrets.
- [ ] **Tier 2 live test** guarded `describe.skipIf(!process.env.RUN_LIVE)`.
- [ ] `README.md` + `.env.example` (`GOOGLE_ACCESS_TOKEN`, `ANTHROPIC_API_KEY`/`LLM_MODEL`, `GCAL_CALENDAR_ID`, `MEETING_QUERY`, optional `RUN_LIVE`).
- [ ] Verify `pnpm -C examples/meeting-prep build && test`.

---

## Task 9: `examples/order-ops` (shopify + email + slack)

Mirror `examples/issue-triage`. Workflow `orderOps.run(input)`:
1. `shopify.getOrder({ orderId })`.
2. `shopify.fulfillOrder({ orderId, trackingNumber })`.
3. For each line item, `shopify.updateInventory({ inventoryItemId, locationId, delta: -quantity })`.
4. `email.send({ to: order.email, from, subject, text: receipt })` (receipt built from the order).
5. `slack.postMessage` an ops notification with the order name + fulfillment status.
Return `{ orderId, fulfilled, itemsAdjusted, receiptSent, alerted }`.

- [ ] Write `pipeline.ts`, `config.ts`, `main.ts`, `cron-trigger.ts`.
- [ ] **Tier 1 composition test** (`test/order-ops.test.ts`): wire `getOrderImpl` (fake Shopify → order w/ 2 items + email), `fulfillOrderImpl`, `updateInventoryImpl`, `sendImpl` (fake email port), `postMessageImpl` (fake Slack) — assert fulfillment happens, inventory adjusted per item, a receipt email is sent to the order email, and Slack gets the order name. No network/secrets.
- [ ] **Tier 2 live test** guarded `describe.skipIf(!process.env.RUN_LIVE)`.
- [ ] `README.md` + `.env.example` (`SHOPIFY_STORE`/`SHOPIFY_ACCESS_TOKEN`, `RESEND_API_KEY`, `SLACK_WEBHOOK_URL`, `ORDER_FROM_EMAIL`, `SHOPIFY_LOCATION_ID`, optional `RUN_LIVE`).
- [ ] Verify `pnpm -C examples/order-ops build && test`.

---

## Task 10: Whole-repo integration gate (run by the orchestrator, not an agent)

- [ ] `pnpm install` (reconcile lockfile), then `pnpm -r build`, then `pnpm -r test`. Fix any cross-package issues. Confirm Tier 2 tests skip.

---

## Self-review notes

- **Scope:** 7 brand packages + 2 demos; Salesforce and Vercel explicitly excluded. `gitlab`/`figma`/`cloudflare` ship demo-ready (no dedicated example this round).
- **No new ADR:** all follow the existing brand-package contract; `gitlab.mergeWhenGreen` reuses the poll-with-retry pattern from `github.mergeWhenGreen`.
- **Google auth:** gmail/gcal/gdrive take a pre-issued `GOOGLE_ACCESS_TOKEN`; OAuth acquisition is out of POC scope (documented in each README).
- **Type consistency:** examples (Tasks 8–9) reference exactly the impls/DTOs from Tasks 1–7 (`searchImpl`/`GmailMessage`, `uploadImpl`/`UploadResult`, `createEventImpl`/`CalEvent`, `getOrderImpl`/`Order`, `fulfillOrderImpl`, `updateInventoryImpl`) + shipped `summarize`/`send`/`postMessage`.
- **Reliability:** scaffolding + `pnpm install` and the final gate are done by the orchestrator in the main loop (NOT a workflow agent), per the lesson from the previous vendor batch where the scaffold agent silently failed and the integrate agent falsely reported PASS.
- **Parallelism (for ultramode):** Tasks 1–7 independent → wave 1 parallel (7 agents). Tasks 8 (needs 5,6,7) + 9 (needs 1) → wave 2 parallel. Task 10 = orchestrator gate.
```
