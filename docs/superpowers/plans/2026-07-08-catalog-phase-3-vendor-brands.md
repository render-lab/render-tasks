# Catalog Phase 3 (Slice B — Vendor Brand Packages) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship 6 vendor **brand** packages devs recognize — `tasks-sentry`, `tasks-pagerduty`, `tasks-jira`, `tasks-discord`, `tasks-intercom`, `tasks-hubspot` — plus two composition demos: **incident-response** (Sentry→llm→Jira→PagerDuty→Discord/Slack) and **support-to-crm** (Intercom→llm→HubSpot→Slack).

**Architecture:** Every package is a **brand** pack (product-specific object model) following the same contract as `tasks-linear`/`tasks-slack`/`tasks-github`: a vendor `*Port` injected via `deps` (faked in tests), a lazily-constructed default port, `*Impl` + wrapped `task`, JSON DTOs, baked-in retry, lazy credential reads. Most default ports are `fetch`-based (mirror `tasks-slack`'s `FetchLike` injection); `tasks-hubspot` uses the official `@hubspot/api-client`. Durable human/async waits (`discord.awaitButton`) are poll-with-retry against an injected port (POC limitation, as with `slack.awaitReaction`/`email.awaitReply`).

**Tech Stack:** TypeScript (ESM/NodeNext), `@renderinc/sdk` 0.6.0 (pinned peer dep), pnpm workspaces, vitest. Vendor access: `fetch` for Sentry/PagerDuty/Jira/Discord/Intercom REST APIs; `@hubspot/api-client` for HubSpot.

## Global Constraints

_Copied verbatim from AGENTS.md. Every task's requirements implicitly include these._

- `@renderinc/sdk` is a **peer dependency pinned to exact `0.6.0`**; also devDependency `0.6.0`. Never a regular dependency.
- Namespaced task names `namespace.taskName`; **one namespace per package; one task per file**.
- **Only JSON-serializable DTOs** cross a task boundary — never a vendor SDK object.
- **Export both** wrapped `x` + raw `xImpl` (deps default to real) per operation.
- **Vendor-appropriate retry** in `retry.ts`; vendor SDK/library retries OFF.
- Credentials read **lazily at first use, never at import**; missing credential fails close to the task that needs it (throw a clear, named error — except where a console fallback matches an existing package, which none here do).
- New tasks re-exported from `index.ts` (else they never register).
- New env vars in the package README env contract AND each example's `.env.example`.
- **Two-tier tests** (ADR-0010): Tier 1 `*.test.ts` hermetic (fakes at the port boundary), gates `pnpm -r test`; Tier 2 `*.live.test.ts` guarded `describe.skipIf(!process.env.RUN_LIVE)`, run only via `pnpm test:live`.
- Node 18+, pnpm 10+. TS strict base config.

## Shared brand-package recipe (applies to Tasks 2–7)

Every vendor package has the identical file layout — mirror **`packages/tasks-linear`** (SDK-backed) or **`packages/tasks-slack`** (`fetch`-backed) as the closest template:

```
packages/tasks-<vendor>/
  package.json      # scaffolded in Task 1
  tsconfig.json     # scaffolded in Task 1
  README.md         # task table + env contract (lazy reads)
  src/
    types.ts        # JSON DTOs (per package below)
    client.ts       # <Vendor>Port + <Vendor>Deps + lazy default port (fetch or SDK) + defaultDeps
    retry.ts        # <VENDOR>_RETRY: Retry
    index.ts        # re-export types, port symbols, retry, and every x/xImpl pair
    <task>.ts       # one file per task: export xImpl(input, deps=defaultDeps) + x = task({name, retry}, xImpl)
  test/
    tasks.test.ts   # one hermetic test per impl using a fake port (assert delegation + DTO mapping)
```

Per-task recipe (mirror `tasks-linear/src/createIssue.ts`):
```ts
export async function <op>Impl(input: <Op>Input, deps: <Vendor>Deps = defaultDeps): Promise<<Op>Result> {
  return deps.<vendor>.<portMethod>(/* mapped args */);   // impl maps SDK/HTTP → JSON DTO
}
export const <op> = task({ name: "<ns>.<op>", retry: <VENDOR>_RETRY }, <op>Impl);
```
`fetch`-backed ports mirror `tasks-slack`'s `webhookPort`: accept `{ fetchImpl?, env? }`, read the token lazily from `env`, throw a clear error on `!res.ok` so the durable retry fires. Tests inject a fake `fetchImpl` or a fake port — **never** hit the network.

---

## Task 1: Scaffolding + single install (serial)

**Files:** create `package.json` + `tsconfig.json` ONLY (no src/tests) for `packages/{tasks-sentry,tasks-pagerduty,tasks-jira,tasks-discord,tasks-intercom,tasks-hubspot}` and `examples/{incident-response,support-to-crm}`; then one `pnpm install`.

- [ ] **Step 1: Scaffold** each package.json (`@render-lab/tasks-<vendor>`, version `0.1.0`, ESM, same scripts block incl. `test` + `test:live` = `vitest run`, peer+dev `@renderinc/sdk 0.6.0`, dev `vitest ^4.1.0`, dev `@types/node`, dev `typescript`) with deps:
  - tasks-sentry, tasks-pagerduty, tasks-jira, tasks-discord, tasks-intercom — **no vendor dep** (use global `fetch`).
  - tasks-hubspot — dep `"@hubspot/api-client": "^12.0.0"`.
- [ ] **Step 2: Scaffold** the two examples mirroring `examples/issue-triage` (`private:true`; deps = the workspace `tasks-*` they compose + `@render-lab/triggers` + `@renderinc/sdk 0.6.0`; devDeps tsx/typescript/@types/node/vitest; scripts dev/build/start/trigger:cron/typecheck + test/test:live):
  - `examples/incident-response` deps: tasks-sentry, tasks-llm, tasks-jira, tasks-pagerduty, tasks-discord, tasks-slack, triggers.
  - `examples/support-to-crm` deps: tasks-intercom, tasks-llm, tasks-hubspot, tasks-slack, triggers.
- [ ] **Step 3:** Every tsconfig = `{"extends":"../../tsconfig.base.json","compilerOptions":{"outDir":"dist","rootDir":"src"},"include":["src"]}`.
- [ ] **Step 4:** Run `pnpm install` once from repo root; confirm the 8 new workspace projects link and it succeeds. ONLY this agent runs `pnpm install` / edits root files.

---

## Task 2: `tasks-sentry` (brand)

Follow the shared recipe. `fetch`-backed. Env contract: `SENTRY_AUTH_TOKEN` (required), `SENTRY_ORG` (required for listing), `SENTRY_HOST` (default `sentry.io`). Base URL `https://<host>/api/0`.

- Port `SentryPort { listIssues(project, query, limit): Promise<SentryIssue[]>; getIssue(issueId): Promise<SentryIssue>; updateIssue(issueId, patch: { status?: string; assignedTo?: string }): Promise<SentryIssue> }`.
- Task names + DTOs:
```ts
export interface SentryIssue { id: string; shortId: string; title: string; culprit: string; level: string; count: number; permalink: string; firstSeen: string; lastSeen: string; status: string; }
export interface ListNewErrorsInput { project: string; query?: string; limit?: number; }   // GET /projects/{org}/{project}/issues/?query=&limit=
export interface GetIssueInput { issueId: string; }                                          // GET /issues/{id}/
export interface ResolveIssueInput { issueId: string; }                                      // PUT /issues/{id}/ {status:"resolved"}
export interface ResolveResult { issueId: string; status: string; }
export interface AssignIssueInput { issueId: string; assignee: string; }                     // PUT /issues/{id}/ {assignedTo}
export interface AssignResult { issueId: string; assignee: string; }
```
- Tasks (files): `listNewErrors` → `SentryIssue[]`; `getIssue` → `SentryIssue`; `resolveIssue` → `ResolveResult`; `assignIssue` → `AssignResult`. `SENTRY_RETRY = { maxRetries: 3, waitDurationMs: 1000, backoffScaling: 2 }`.
- [ ] Write `retry.ts`, `types.ts`, `client.ts` (fetch port; auth `Authorization: Bearer ${SENTRY_AUTH_TOKEN}`; map JSON → DTO), the 4 task files, `index.ts`, `test/tasks.test.ts` (fake port per impl), `README.md`.
- [ ] **Failing test first** for `listNewErrorsImpl` (fake port returns one issue; assert DTO passthrough + that `limit`/`query` reach the port). Then implement. Verify `pnpm -C packages/tasks-sentry build && test`.

---

## Task 3: `tasks-pagerduty` (brand)

Follow the recipe. `fetch`-backed. Env: `PAGERDUTY_ROUTING_KEY` (Events API v2, required for trigger/ack/resolve), `PAGERDUTY_API_TOKEN` (REST, required for `addNote`). Events API `https://events.pagerduty.com/v2/enqueue`; REST `https://api.pagerduty.com`.

- Port `PagerDutyPort { enqueue(action: "trigger"|"acknowledge"|"resolve", payload): Promise<{ dedupKey: string; status: string }>; addNote(incidentId, note): Promise<{ noteId: string }> }`.
- Task names + DTOs:
```ts
export type Severity = "critical"|"error"|"warning"|"info";
export interface TriggerInput { summary: string; source: string; severity?: Severity; dedupKey?: string; details?: { [k: string]: string }; }
export interface EventResult { dedupKey: string; status: string; }
export interface AckInput { dedupKey: string; }
export interface ResolveInput { dedupKey: string; }
export interface AddNoteInput { incidentId: string; note: string; }
export interface AddNoteResult { incidentId: string; noteId: string; }
```
- Tasks: `trigger` (Events v2 `event_action:"trigger"`, `dedup_key` optional, `payload.severity` default `"error"`) → `EventResult`; `acknowledge` → `EventResult`; `resolve` → `EventResult`; `addNote` (REST `POST /incidents/{id}/notes`, header `Authorization: Token token=...`) → `AddNoteResult`. `PD_RETRY = { maxRetries: 4, waitDurationMs: 1000, backoffScaling: 2 }`.
- [ ] **Failing test first** for `triggerImpl` (fake port; assert severity default + dedupKey echoed). Implement all four, `index.ts`, README (env contract), tests. Verify build+test.

---

## Task 4: `tasks-jira` (brand)

Follow the recipe. `fetch`-backed, HTTP Basic auth (`Authorization: Basic base64(email:token)`). Env: `JIRA_BASE_URL` (e.g. `https://acme.atlassian.net`), `JIRA_EMAIL`, `JIRA_API_TOKEN`. REST v3 under `/rest/api/3`.

- Port `JiraPort { createIssue(fields): Promise<{ id: string; key: string }>; transition(issueKey, to): Promise<void>; comment(issueKey, body): Promise<{ id: string }>; search(jql, limit): Promise<JiraIssue[]> }`.
- Task names + DTOs:
```ts
export interface JiraIssue { key: string; summary: string; status: string; url: string; }
export interface CreateIssueInput { projectKey: string; summary: string; description?: string; issueType?: string; labels?: string[]; }  // issueType default "Task"
export interface CreateIssueResult { id: string; key: string; url: string; }
export interface TransitionInput { issueKey: string; to: string; }   // transition name or id
export interface TransitionResult { issueKey: string; to: string; }
export interface CommentInput { issueKey: string; body: string; }
export interface CommentResult { issueKey: string; commentId: string; }
export interface JqlInput { jql: string; limit?: number; }
```
- Tasks: `createIssue` (POST `/issue`; build `fields`; `url = ${JIRA_BASE_URL}/browse/${key}`) → `CreateIssueResult`; `transition` (resolve transition id via GET `/issue/{key}/transitions` if `to` is a name, then POST) → `TransitionResult`; `comment` (POST `/issue/{key}/comment`) → `CommentResult`; `jql` (POST `/search` with `jql`,`maxResults`) → `JiraIssue[]`. `JIRA_RETRY = { maxRetries: 3, waitDurationMs: 1000, backoffScaling: 2 }`.
- [ ] **Failing test first** for `createIssueImpl` (fake port returns `{id,key}`; assert `url` built from key + issueType default applied). Implement all four, index, README, tests. Verify build+test.

---

## Task 5: `tasks-discord` (brand)

Follow the recipe. `fetch`-backed, bot token (`Authorization: Bot ${DISCORD_BOT_TOKEN}`). Base `https://discord.com/api/v10`. Env: `DISCORD_BOT_TOKEN`. `awaitButton` needs an interaction store the bot can't provide standalone → inject an `InteractionPort`; default is `undefined` and `awaitButtonImpl` throws a clear "no interaction source configured" (fail-close, documented POC limitation — same shape as `email.awaitReply`).

- Ports: `DiscordPort { postMessage(channelId, content, components?): Promise<{ id: string }>; createThread(channelId, name, messageId?): Promise<{ id: string }> }`; optional `InteractionPort { findClick(messageId, customId?): Promise<{ userId: string; customId: string } | null> }`; `DiscordDeps { discord: DiscordPort; interactions?: InteractionPort }`.
- Task names + DTOs:
```ts
export type Json = string|number|boolean|null|Json[]|{[k:string]:Json};
export interface PostMessageInput { channelId: string; content: string; components?: Json[]; }   // components = Discord action rows (buttons)
export interface MessageRef { messageId: string; channelId: string; }
export interface CreateThreadInput { channelId: string; name: string; messageId?: string; }
export interface ThreadRef { threadId: string; }
export interface AwaitButtonInput { messageId: string; customId?: string; }
export interface AwaitButtonResult { clicked: true; userId: string; customId: string; }
```
- Tasks: `postMessage` (POST `/channels/{id}/messages`) → `MessageRef`; `createThread` (POST `/channels/{id}/threads` or message-thread) → `ThreadRef`; `awaitButton` — require `deps.interactions`; `const hit = await interactions.findClick(messageId, customId)`; if `null` throw `new Error("awaitButton: no click yet")` so the retry re-polls; else return `AwaitButtonResult`. `DISCORD_RETRY = { maxRetries: 3, waitDurationMs: 1000, backoffScaling: 2 }`; `AWAIT_BUTTON_RETRY = { maxRetries: 360, waitDurationMs: 10000, backoffScaling: 1 }`.
- [ ] **Failing test first**: `awaitButtonImpl` throws when `interactions.findClick` returns null; returns `AwaitButtonResult` when it returns a click; throws "no interaction source" when `deps.interactions` absent. Also test `postMessageImpl` delegation. Implement all three, both retries, index, README, tests. Verify build+test.

---

## Task 6: `tasks-intercom` (brand)

Follow the recipe. `fetch`-backed, bearer token. Base `https://api.intercom.io`. Env: `INTERCOM_ACCESS_TOKEN`.

- Port `IntercomPort { getConversation(id): Promise<Conversation>; reply(conversationId, body, type): Promise<{ id: string }>; tagContact(contactId, tag): Promise<void>; createTicket(input): Promise<{ id: string }> }`.
- Task names + DTOs:
```ts
export interface ConversationPart { author: string; body: string; }
export interface Conversation { id: string; state: string; contactId: string | null; parts: ConversationPart[]; }
export interface GetConversationInput { conversationId: string; }
export interface ReplyInput { conversationId: string; body: string; type?: "comment"|"note"; }   // default "comment"
export interface ReplyResult { conversationId: string; partId: string; }
export interface TagUserInput { contactId: string; tag: string; }
export interface TagUserResult { contactId: string; tag: string; }
export interface CreateTicketInput { title: string; description: string; contactId?: string; }
export interface CreateTicketResult { ticketId: string; }
```
- Tasks: `getConversation` (GET `/conversations/{id}`; flatten `conversation_parts` → `parts`) → `Conversation`; `reply` (POST `/conversations/{id}/reply`) → `ReplyResult`; `tagUser` (POST `/contacts/{id}/tags`) → `TagUserResult`; `createTicket` (POST `/tickets`) → `CreateTicketResult`. `INTERCOM_RETRY = { maxRetries: 3, waitDurationMs: 1000, backoffScaling: 2 }`.
- [ ] **Failing test first** for `getConversationImpl` (fake port returns a conversation with parts; assert flattening + DTO). Implement all four, index, README, tests. Verify build+test.

---

## Task 7: `tasks-hubspot` (brand)

Follow the recipe but **SDK-backed** (`@hubspot/api-client`) — mirror `tasks-linear`'s SDK port. Env: `HUBSPOT_ACCESS_TOKEN`. Lazy `new Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN })`.

- Port `HubspotPort { upsertContact(email, props): Promise<{ id: string; created: boolean }>; logActivity(contactId, note): Promise<{ id: string }>; createDeal(props): Promise<{ id: string }> }`.
- Task names + DTOs:
```ts
export interface UpsertContactInput { email: string; properties?: { [k: string]: string }; }
export interface UpsertContactResult { contactId: string; created: boolean; }
export interface LogActivityInput { contactId: string; note: string; }
export interface LogActivityResult { contactId: string; engagementId: string; }
export interface CreateDealInput { name: string; amount?: number; stage?: string; contactId?: string; }
export interface CreateDealResult { dealId: string; url?: string; }
```
- Tasks: `upsertContact` (search by email → create or update via CRM contacts API; `created` reflects which path) → `UpsertContactResult`; `logActivity` (create a NOTE engagement associated to the contact) → `LogActivityResult`; `createDeal` (create a deal, optionally associate the contact) → `CreateDealResult`. `HUBSPOT_RETRY = { maxRetries: 3, waitDurationMs: 1000, backoffScaling: 2 }`.
- [ ] **Failing test first** for `upsertContactImpl` (fake port returns `{id,created:true}`; assert email + props reach the port). Implement all three, index, README, tests. Verify build+test.

---

## Task 8: `examples/incident-response` (sentry + llm + jira + pagerduty + discord + slack)

Mirror `examples/issue-triage`. Workflow `incident.run(input)`:
1. `listNewErrors({ project, limit })` from Sentry.
2. Fan out (`Promise.all`) per error: `llm.classify` against a small taxonomy (`{severity, team}` labels) to decide severity/routing.
3. For each classified error: `jira.createIssue({ projectKey, summary, description })`; if severity is `critical`/`error`, `pagerduty.trigger({ summary, source: "sentry", severity, dedupKey: error.shortId })`.
4. Post one digest to both `discord.postMessage` and `slack.postMessage` with the created issue keys + paged status.
Return `{ errors, issuesCreated, paged, alerted }`.

- [ ] Write `pipeline.ts` (the workflow), `config.ts`, `main.ts`, `cron-trigger.ts` (mirror issue-triage).
- [ ] **Tier 1 composition test** (`test/incident.test.ts`): wire the impls — `listNewErrorsImpl` (fake Sentry port → one critical error), `classifyImpl` (fake llm chat), `createIssueImpl` (fake Jira port), `triggerImpl` (fake PD port), `postMessageImpl` (fake Slack) — assert a critical error creates a Jira issue, triggers PagerDuty with the error's `shortId` as `dedupKey`, and the Slack digest contains the Jira key. No network/secrets.
- [ ] **Tier 2 live test** (`test/incident.live.test.ts`) guarded `describe.skipIf(!process.env.RUN_LIVE)`.
- [ ] `README.md` + `.env.example` (env from all composed packages + `INCIDENT_PROJECT`, `JIRA_PROJECT_KEY`, `DISCORD_CHANNEL_ID`, `SLACK_WEBHOOK_URL`, optional `RUN_LIVE`).
- [ ] Verify `pnpm -C examples/incident-response build && test`.

---

## Task 9: `examples/support-to-crm` (intercom + llm + hubspot + slack)

Mirror `examples/issue-triage`. Workflow `support.run(input)`:
1. `intercom.getConversation({ conversationId })`.
2. `llm.summarize` the conversation parts into a one-paragraph summary.
3. `hubspot.upsertContact({ email })` then `hubspot.logActivity({ contactId, note: summary })`.
4. `slack.postMessage` a notification with the summary + contact id.
Return `{ conversationId, contactId, summary, alerted }`.

- [ ] Write `pipeline.ts`, `config.ts`, `main.ts`, `cron-trigger.ts`.
- [ ] **Tier 1 composition test** (`test/support.test.ts`): wire `getConversationImpl` (fake Intercom), `summarizeImpl` (fake llm), `upsertContactImpl` + `logActivityImpl` (fake HubSpot), `postMessageImpl` (fake Slack) — assert the summary is logged to the resolved contact and posted to Slack.
- [ ] **Tier 2 live test** guarded `describe.skipIf(!process.env.RUN_LIVE)`.
- [ ] `README.md` + `.env.example`.
- [ ] Verify `pnpm -C examples/support-to-crm build && test`.

---

## Task 10: Whole-repo integration gate

- [ ] From repo root run `pnpm -r build` then `pnpm -r test`. Fix any cross-package typecheck/DTO/index-export/test issues in place until both pass. Confirm Tier 2 tests skip (no `RUN_LIVE`).

---

## Self-review notes

- **Scope:** 6 brand packages + 2 demos; the remaining vendor packages (Salesforce, Discord awaitButton infra, Shopify, GitLab, Figma, Vercel, Cloudflare, etc.) are the next batch, not this one.
- **No new ADR:** all follow the existing brand-package contract; `discord.awaitButton`'s injected `InteractionPort` reuses the established poll-with-retry + fail-close pattern (`slack.awaitReaction`, `email.awaitReply`).
- **Type consistency:** examples (Tasks 8–9) reference exactly the impls/DTOs defined in Tasks 2–7 (`listNewErrorsImpl`/`SentryIssue`, `createIssueImpl`/`CreateIssueResult` (jira), `triggerImpl`/`TriggerInput`, `getConversationImpl`/`Conversation`, `upsertContactImpl`/`logActivityImpl`) plus `classify`/`summarize`/`postMessage` from shipped packages.
- **Parallelism (for ultramode):** Task 1 serial (scaffold + install). Tasks 2–7 independent → wave 1 parallel (6 agents). Tasks 8 (needs 2,4,3,5) and 9 (needs 6,7) → wave 2 parallel. Task 10 final serial gate.
```
