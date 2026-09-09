# Task Surface Roadmap

Most packs started with a thin 3–5 task surface — enough to prove the contract and anchor
a demo, not enough to be a package a dev reaches for by default. This doc defines the
**target surface** for each package: the full set of tasks it should expose to feel
complete for the common workflows (roughly 8–14 tasks each — full CRUD + list/search + the
key vendor actions), without mirroring the entire vendor SDK.

Nearly all of it is now built, and 18 packs added in the later expansion waves
(`tasks-exa`, `tasks-firecrawl`, `tasks-browserbase`, `tasks-e2b`, `tasks-elevenlabs`,
`tasks-replicate`, `tasks-pinecone`, `tasks-braintrust`, `tasks-langsmith`,
`tasks-posthog`, `tasks-datadog`, `tasks-launchdarkly`, `tasks-workos`, `tasks-zendesk`,
`tasks-snowflake`, `tasks-salesforce`, `tasks-twilio`, `tasks-cloudinary`) shipped with
their surface designed up front and were never enumerated below. **The generated catalog
on the website is the complete, current list** — it reads the task names straight out of
the source. Read this doc for the argument about what each pack should cover; read the
catalog for what exists.

**Shape follows [ADR-0013](adr/0013-vendor-first-package-shape.md): vendor-first.** The
default is a **vendor (brand) pack — one pack per product**, full-fidelity to that product's
object model. A **capability** pack (swappable drivers behind one surface) is the *exception*,
built only for a short, closed list of commodities. The tell: **do people *choose* this tool
(→ vendor pack) or *swap* it (→ capability)?** Render's own primitives are **first-party
packs** ([ADR-0015](adr/0015-render-first-party-primitive-packs.md)).

Legend: **✅ shipped** · **⬜ to build**. When built, each task follows the same contract
([`AGENTS.md`](../AGENTS.md)): port-injected, `*Impl` + wrapped task, JSON DTOs, baked-in
retry, lazy creds, a hermetic test, and — where it does HTTP — the shared `@render-lab/tasks-core`
client/poll helpers ([ADR-0014](adr/0014-shared-task-core-mechanism-library.md)). New writes
ship with their matching read. Cross-pack overlaps are flagged rather than duplicated.

---

## Capability packages *(the closed exception list — ADR-0013)*

These are the only capability packs. The list is closed; adding to it needs an ADR. Everything
else is a vendor pack.

### tasks-llm
| Task | Status | Note |
| --- | --- | --- |
| `llm.classify` | ✅ | |
| `llm.summarize` | ✅ | |
| `llm.complete` | ✅ | |
| `llm.extract` | ✅ | Structured extraction to a caller JSON schema — the most-reused LLM primitive. |
| `llm.chat` | ✅ | Multi-turn chat as a durable task. |
| `llm.rerank` | ✅ | Reorder candidates by relevance (retrieval half of RAG). |
| `llm.moderate` | ✅ | Safety/policy classification. |
| `llm.translate` | ✅ | Translate text between languages. |

### tasks-scrape  *(plain fetch/extract only — differentiated crawl/render is a vendor pack)*
| Task | Status | Note |
| --- | --- | --- |
| `scrape.fetch` | ✅ | |
| `scrape.extract` | ✅ | |
| `scrape.toMarkdown` | ✅ | Fetch + readability → clean markdown (RAG/agent input format). |
| `scrape.crawl` | ✅ | Bounded multi-page crawl over plain fetch; per-URL durable fan-out. |
| `scrape.extractLinks` | ✅ | Pull links to feed a crawl/audit. |
| `scrape.extractMetadata` | ✅ | Title/OG/meta tags. |
| `scrape.sitemap` | ✅ | Seed a crawl from sitemap.xml. |
| ~~`scrape.screenshot`~~ | — | **Moved out.** JS-render, screenshots, and managed crawl are differentiated — they belong in vendor packs (`tasks-firecrawl`, `tasks-browserbase`), not a driver here (ADR-0013 corollary). |

### tasks-http  *(keep lean — an escape hatch, not a client lib)*
| Task | Status | Note |
| --- | --- | --- |
| `http.request` | ✅ | Returns the full response incl. 4xx (escape hatch); keeps its own fetch, not `tasks-core`'s client. |
| `http.poll` | ✅ | |
| `http.webhookVerify` | ✅ | |
| `http.graphql` | ✅ | GraphQL query/mutation with variables. |
| `http.paginate` | ✅ | Follow cursor/`Link` pagination and accumulate. |
| `http.download` | ✅ | Stream a URL to `tasks-storage` (compose, don't duplicate). |

### tasks-agent  *(orchestration primitive — no vendor to name)*
| Task | Status | Note |
| --- | --- | --- |
| `agent.plan` | ✅ | |
| `agent.step` | ✅ | |
| `agent.reflect` | ✅ | |
| `agent.loop` | ✅ | |
| `agent.runTool` | ✅ | Execute one named tool as its own durable subtask. |
| `agent.compressHistory` | ✅ | Summarize the ReAct trace to fit context. |
| `agent.route` | ✅ | Pick a tool-set/sub-workflow from the goal. |
| `agent.memory` | ✅ | KV-backed scratchpad across runs (composes `tasks-render-kv`). |

> Other enumerated capability exceptions not yet built: `tasks-embed`, `tasks-storage`
> (blob over S3/R2/GCS), plus orchestration primitives `tasks-eval`, `tasks-mcp`, native
> `tasks-rag`. See [`catalog.md`](../catalog.md). **`tasks-keyvalue` and the generic
> `tasks-postgres` are superseded** by the first-party `tasks-render-kv` / `tasks-render-postgres` packs
> below for the Render-native case (ADR-0015); a provider-agnostic facade returns only if
> real swap-demand appears.

---

## First-party Render packs *(ADR-0015)*

Render's own primitives are first-party packs — not generic capabilities. They own the
zero-config **private-network** connection (Render injects `DATABASE_URL` / `REDIS_URL`),
read lazily at first use (ADR-0007), and are the reference "runs on the platform it targets"
packs. Namespaces are reserved first-party (`render/*`, ADR-0002).

### tasks-render-postgres  *(data-plane — talk to your Render Postgres; `pg` driver)*
| Task | Status | Note |
| --- | --- | --- |
| `postgres.query` | ✅ | Parameterized SELECT → JSON rows. The everyday read. |
| `postgres.execute` | ✅ | INSERT/UPDATE/DELETE → `rowCount`. |
| `postgres.upsert` | ✅ | Insert-or-update by key — the common workflow write. |
| `postgres.transaction` | ✅ | Run statements atomically; one durable attempt = one tx. |
| `postgres.migrate` | ✅ | Apply named, idempotent migrations at most once (ledger-tracked). |
| `postgres.batchInsert` | ⬜ | Bulk insert (fan-in sink for pipelines). |
| `postgres.snapshotToStorage` | ⬜ | Dump a query/table to blob (composes `tasks-storage`). |

### tasks-render-kv  *(data-plane — Valkey/Redis-compatible Render Key Value; `ioredis` driver)*
| Task | Status | Note |
| --- | --- | --- |
| `kv.get` · `kv.set` | ✅ | With optional TTL. Workflow scratch state. |
| `kv.incr` | ✅ | Atomic counters (rate/quotas). |
| `kv.expire` · `kv.delete` | ✅ | TTL management / cleanup. |
| `kv.lock` · `kv.unlock` | ✅ | **Distributed lock** (SET NX EX) + token-checked release — dedupe / idempotency guard. The headline workflow primitive. |
| `kv.getJson` · `kv.setJson` | ⬜ | Typed convenience over get/set. |

### tasks-render  *(control-plane — Render API; durable orchestration verbs only, not an API mirror)*
Scope is the **async ops that benefit from durability**; read-only browsing and config CRUD
stay with the Dashboard / CLI / [Render MCP](../README.md). Lower priority than the data-plane
packs above.
| Task | Status | Note |
| --- | --- | --- |
| `render.triggerDeploy` | ✅ | Kick a service deploy. Non-idempotent fire; pair with `awaitDeploy`. |
| `render.awaitDeploy` | ✅ | Durably poll until a deploy is live/failed (`pollGate`, like `mergeWhenGreen`). CI/CD promote-or-rollback. |
| `render.scaleService` | ✅ | Set instance count / plan — scale up before a batch job, down after. |
| `render.suspendService` · `render.resumeService` | ✅ | Cost/ops automation. |
| `render.provisionPostgres` · `render.provisionKeyValue` | ✅ | Create data primitives + wait ready (ephemeral envs). Idempotent by name ([ADR-0018](adr/0018-idempotent-provision-find-or-create.md)). |
| `render.createPrivateService` | ✅ | Provision a **private service** (the "pserv" ask) + wait ready. A private service is reached over plain private-network HTTP; the only pack-worthy verb is provisioning it. Idempotent by name ([ADR-0018](adr/0018-idempotent-provision-find-or-create.md)). |
| `render.getService` | ✅ | Minimal read to resolve ids / poll state (not a full listing API). |

---

## Vendor (brand) packages

The default shape. Grouped by domain; each targets full-fidelity to its product.

### Dev tools & incident

#### tasks-github
| Task | Status | Note |
| --- | --- | --- |
| `github.listNewIssues` · `applyLabels` · `openPR` · `reviewPR` · `mergeWhenGreen` · `dispatchWorkflow` · `searchCode` | ✅ | shipped |
| `github.createIssue` | ✅ | |
| `github.getIssue` | ✅ | |
| `github.commentOnIssue` | ✅ | |
| `github.updateIssue` | ✅ | State/body/assignees. |
| `github.getPR` | ✅ | Read PR state/diff for review. |
| `github.getFileContents` | ✅ | Agentic-coding read. |
| `github.commitFile` | ✅ | Agentic-coding write (read → edit → PR). |

#### tasks-gitlab
| Task | Status | Note |
| --- | --- | --- |
| `gitlab.listMergeRequests` · `mergeWhenGreen` · `createIssue` · `comment` | ✅ | shipped |
| `gitlab.createMergeRequest` | ✅ | |
| `gitlab.getMergeRequest` | ✅ | |
| `gitlab.triggerPipeline` | ✅ | |
| `gitlab.getPipelineStatus` | ✅ | |
| `gitlab.getIssue` | ✅ | |
| `gitlab.closeIssue` | ✅ | |

#### tasks-linear
| Task | Status | Note |
| --- | --- | --- |
| `linear.createIssue` · `moveIssue` · `commentOnIssue` · `listCycleIssues` · `linkPR` | ✅ | shipped |
| `linear.getIssue` | ✅ | |
| `linear.searchIssues` | ✅ | Filter-based; dedupe before create. |
| `linear.assignIssue` | ✅ | |
| `linear.setPriority` | ✅ | |
| `linear.addLabel` | ✅ | |
| `linear.listTeams` | ✅ | Discover `teamId`. |
| `linear.createProject` | ✅ | Project-level automation. |

#### tasks-jira
| Task | Status | Note |
| --- | --- | --- |
| `jira.createIssue` · `transition` · `comment` · `jql` | ✅ | shipped |
| `jira.getIssue` | ✅ | |
| `jira.updateIssue` | ✅ | Fields. |
| `jira.assignIssue` | ✅ | |
| `jira.listTransitions` | ✅ | Discover valid transitions. |
| `jira.linkIssues` | ✅ | Relate duplicates/blockers. |
| `jira.addAttachment` | ✅ | |

#### tasks-sentry
| Task | Status | Note |
| --- | --- | --- |
| `sentry.listNewErrors` · `getIssue` · `resolveIssue` · `assignIssue` | ✅ | shipped |
| `sentry.getLatestEvent` | ✅ | Stacktrace/context for LLM triage. |
| `sentry.ignoreIssue` | ✅ | Mute noisy groups. |
| `sentry.addComment` | ✅ | Annotate during triage. |
| `sentry.listEvents` | ✅ | Events of an issue. |
| `sentry.listProjects` | ✅ | Discovery. |

#### tasks-pagerduty
| Task | Status | Note |
| --- | --- | --- |
| `pagerduty.trigger` · `acknowledge` · `resolve` · `addNote` | ✅ | shipped |
| `pagerduty.listIncidents` | ✅ | |
| `pagerduty.getIncident` | ✅ | |
| `pagerduty.assignIncident` | ✅ | |
| `pagerduty.listOnCall` | ✅ | Who to notify. |
| `pagerduty.snooze` | ✅ | |

### Comms

#### tasks-slack
| Task | Status | Note |
| --- | --- | --- |
| `slack.postMessage` · `openThread` · `updateMessage` · `awaitReaction` · `uploadFile` | ✅ | shipped |
| `slack.awaitReply` | ✅ | Durable wait on a threaded text reply. |
| `slack.addReaction` | ✅ | Ack patterns. |
| `slack.scheduleMessage` | ✅ | Send later. |
| `slack.listChannelHistory` | ✅ | Read context before acting. |
| `slack.getPermalink` | ✅ | Deep-link a message elsewhere. |

#### tasks-discord
| Task | Status | Note |
| --- | --- | --- |
| `discord.postMessage` · `createThread` · `awaitButton` | ✅ | shipped |
| `discord.editMessage` | ✅ | Update a posted message. |
| `discord.addReaction` | ✅ | Ack patterns. |
| `discord.awaitReaction` | ✅ | Durable wait on an emoji reaction. |
| `discord.createWebhookMessage` | ✅ | Post via channel webhook (no bot presence). |
| `discord.listMessages` | ✅ | Read channel context. |

#### tasks-resend  *(email — vendor-first per [ADR-0016](adr/0016-transactional-comms-vendor-first.md))*
| Task | Status | Note |
| --- | --- | --- |
| `resend.send` · `resend.template` · `resend.awaitReply` | ✅ | Renamed from `tasks-email` / `email.*`. |
| `resend.sendBatch` | ✅ | Bulk send with per-recipient substitutions. |
| `resend.createBroadcast` · `resend.sendBroadcast` | ✅ | Resend broadcasts — the differentiated surface a capability would have hidden. |
| `resend.addContact` · `resend.listAudiences` | ✅ | Audiences/contacts. |
| `resend.getDeliveryStatus` | ✅ | Poll delivery/bounce (durable). |
| `resend.verifyWebhook` | ✅ | Verify Resend event webhooks. |

> **Transactional comms are vendor-first, not capabilities** ([ADR-0016](adr/0016-transactional-comms-vendor-first.md)):
> each provider is its own pack, full-fidelity to its API. Candidate packs (not yet built):
> other **email** (`tasks-sendgrid`, `tasks-postmark`), **SMS** (`tasks-twilio`, `tasks-vonage`),
> and **push** (`tasks-fcm`, `tasks-onesignal`, `tasks-expo`). No generic `tasks-email` /
> `tasks-sms` / `tasks-push` capability; a thin `notify.*` facade comes later only on real
> swap-demand.

### Product / SaaS

#### tasks-stripe
| Task | Status | Note |
| --- | --- | --- |
| `stripe.getFailedInvoice` · `retryCharge` · `dunningStep` · `refund` | ✅ | shipped |
| `stripe.verifyWebhook` | ✅ | Signature verify — the front door for Stripe workflows. |
| `stripe.getCustomer` | ✅ | |
| `stripe.createCustomer` | ✅ | |
| `stripe.listSubscriptions` | ✅ | |
| `stripe.cancelSubscription` | ✅ | |
| `stripe.createInvoice` | ✅ | |
| `stripe.createPaymentIntent` | ✅ | |
| `stripe.createCheckoutSession` | ✅ | Hosted checkout link. |

#### tasks-notion
| Task | Status | Note |
| --- | --- | --- |
| `notion.queryDatabase` · `upsertPage` · `appendBlock` · `pageToMarkdown` | ✅ | shipped |
| `notion.getPage` | ✅ | Properties/metadata. |
| `notion.search` | ✅ | Find by title; dedupe before upsert. |
| `notion.updateProperties` | ✅ | Update row fields without rewriting body. |
| `notion.createDatabase` | ✅ | Bootstrap a tracker. |
| `notion.archivePage` | ✅ | Cleanup. |
| `notion.listUsers` | ✅ | Resolve assignees. |

#### tasks-intercom
| Task | Status | Note |
| --- | --- | --- |
| `intercom.getConversation` · `reply` · `tagUser` · `createTicket` | ✅ | shipped |
| `intercom.searchConversations` | ✅ | Find conversations to act on. |
| `intercom.assignConversation` | ✅ | Route. |
| `intercom.closeConversation` | ✅ | Lifecycle. |
| `intercom.getContact` | ✅ | |
| `intercom.updateContact` | ✅ | Enrichment. |
| `intercom.addNote` | ✅ | Internal annotation. |

#### tasks-hubspot
| Task | Status | Note |
| --- | --- | --- |
| `hubspot.upsertContact` · `logActivity` · `createDeal` | ✅ | shipped |
| `hubspot.getContact` | ✅ | |
| `hubspot.searchContacts` | ✅ | Read/dedupe before write. |
| `hubspot.updateDeal` | ✅ | |
| `hubspot.moveDealStage` | ✅ | |
| `hubspot.createCompany` | ✅ | |
| `hubspot.createTask` | ✅ | Follow-up automation. |
| `hubspot.addToList` | ✅ | Segmentation. |

#### tasks-shopify
| Task | Status | Note |
| --- | --- | --- |
| `shopify.getOrder` · `listOrders` · `fulfillOrder` · `updateInventory` | ✅ | shipped |
| `shopify.refundOrder` | ✅ | Money-path complement to fulfill. |
| `shopify.cancelOrder` | ✅ | |
| `shopify.getProduct` | ✅ | |
| `shopify.listProducts` | ✅ | |
| `shopify.createProduct` | ✅ | |
| `shopify.updateProduct` | ✅ | |
| `shopify.getCustomer` | ✅ | |
| `shopify.searchCustomers` | ✅ | |

### CMS

Headless CMS is a *choose-the-tool* decision (you pick Sanity vs Contentful vs Strapi; you
don't hot-swap them), so each is a vendor pack — no generic `tasks-cms` capability.

#### tasks-sanity
| Task | Status | Note |
| --- | --- | --- |
| `sanity.query` · `getDocument` · `createDocument` · `patchDocument` · `deleteDocument` | ✅ | shipped (GROQ + document CRUD) |
| `sanity.getDocuments` | ✅ | Batch multi-get by id. |
| `sanity.deleteByQuery` | ✅ | Delete all documents matching a GROQ query. |
| `sanity.mutate` | ✅ | Raw atomic transaction — the primitive the write tasks wrap. |
| `sanity.uploadAsset` | ✅ | Upload image/file (bounded base64). |
| `sanity.deleteAsset` | ✅ | |
| webhooks: `sanityAdapter` | ✅ | `sanity-webhook-signature` HMAC (ADR-0017). |

#### tasks-contentful
| Task | Status | Note |
| --- | --- | --- |
| `contentful.getEntries` · `getEntry` · `createEntry` · `updateEntry` · `deleteEntry` | ✅ | shipped (CDA read + CMA write) |
| `contentful.publishEntry` · `unpublishEntry` | ✅ | Publish lifecycle (version-based). |
| `contentful.getAssets` · `createAsset` · `publishAsset` | ✅ | Asset create + process + publish. |
| `contentful.getContentTypes` | ✅ | Discover the content model. |
| webhooks: `contentfulAdapter` | ✅ | Canonical-string request-signature HMAC (ADR-0017). |

#### tasks-strapi
| Task | Status | Note |
| --- | --- | --- |
| `strapi.find` · `findOne` · `create` · `update` · `delete` | ✅ | shipped (Strapi 5, documentId-based) |
| `strapi.upload` | ✅ | Media Library upload (bounded base64). |
| `strapi.findMedia` · `deleteMedia` | ✅ | Media Library list/delete. |
| webhooks: `strapiAdapter` | ✅ | Shared-secret header (Strapi has no HMAC signing; ADR-0017). |

### Productivity (Google Workspace)

#### tasks-gmail
| Task | Status | Note |
| --- | --- | --- |
| `gmail.search` · `draft` · `label` · `send` | ✅ | shipped |
| `gmail.getMessage` | ✅ | Full body (search returns metadata only). |
| `gmail.getThread` | ✅ | |
| `gmail.reply` | ✅ | In-thread reply. |
| `gmail.forward` | ✅ | |
| `gmail.createLabel` | ✅ | |
| `gmail.archive` | ✅ | |
| `gmail.trash` | ✅ | |
| `gmail.awaitReply` | ✅ | Durable wait for a human email reply. |

#### tasks-gcal
| Task | Status | Note |
| --- | --- | --- |
| `gcal.createEvent` · `suggestTime` · `respond` · `listEvents` | ✅ | shipped |
| `gcal.updateEvent` | ✅ | Reschedule/edit. |
| `gcal.deleteEvent` | ✅ | Cancel. |
| `gcal.getEvent` | ✅ | |
| `gcal.findFreeBusy` | ✅ | Free/busy across attendees. |
| `gcal.quickAdd` | ✅ | Natural-language create. |

#### tasks-gdrive
| Task | Status | Note |
| --- | --- | --- |
| `gdrive.upload` · `search` · `export` | ✅ | shipped |
| `gdrive.getFile` | ✅ | Metadata. |
| `gdrive.download` | ✅ | Content. |
| `gdrive.share` | ✅ | Permissions — essential for hand-off. |
| `gdrive.createFolder` | ✅ | |
| `gdrive.move` | ✅ | |
| `gdrive.copy` | ✅ | |
| `gdrive.delete` | ✅ | |

### Infra

#### tasks-cloudflare
| Task | Status | Note |
| --- | --- | --- |
| `cloudflare.purgeCache` · `dnsUpsert` · `deployWorker` | ✅ | shipped |
| `cloudflare.listDnsRecords` | ✅ | |
| `cloudflare.deleteDnsRecord` | ✅ | |
| `cloudflare.workersKvPut` | ✅ | Edge state (distinct from `tasks-render-kv`). |
| `cloudflare.workersKvGet` | ✅ | |
| `cloudflare.uploadToR2` | ⬜ | Prefer `tasks-storage` unless CF-specific. |

#### tasks-figma
| Task | Status | Note |
| --- | --- | --- |
| `figma.getFile` · `exportFrame` · `listComments` | ✅ | shipped |
| `figma.postComment` | ✅ | Write feedback back into the file. |
| `figma.getFileNodes` | ✅ | Fetch specific nodes. |
| `figma.getComponents` | ✅ | Design-system inventory. |
| `figma.getStyles` | ✅ | |
| `figma.getVersions` | ✅ | |

---

## Candidate vendor packs *(not yet built)*

Under ADR-0013 the differentiated and agentic tools are their own vendor packs, not
drivers. Most of that wave has shipped. Still unbuilt, prioritized in
[`catalog.md`](../catalog.md): `tasks-tavily` (search), `tasks-deepgram` (STT),
`tasks-fal` / `tasks-stability` (image generation), `tasks-qdrant` (self-hosted vectors),
`tasks-llamaindex`, `tasks-textract` (OCR), and `tasks-clay` (enrichment).

---

## Cross-cutting notes

- **Vendor-first is the default; the capability list is closed.** New packs are vendor packs
  unless the thing is one of the enumerated commodities (ADR-0013). A vendor's commodity
  endpoint (e.g. OpenAI chat) lives in the capability pack (`tasks-llm`); its differentiated
  products get their own vendor packs.
- **Render primitives are first-party** (ADR-0015): `tasks-render-postgres` / `tasks-render-kv` own the
  zero-config private-network connection; `tasks-render` control-plane is scoped to durable
  orchestration verbs (deploy/provision/scale), not an API mirror. They supersede the generic
  `tasks-postgres` / `tasks-keyvalue`.
- **Reads for writes / discovery** are the bulk of the additions — dedupe-before-create,
  read-after-write, and `list*`/`get*` tasks so callers stop hardcoding ids.
- **Durable waits** (`slack.awaitReply`, `gmail.awaitReply`, `discord.awaitReaction`,
  `render.awaitDeploy`) reuse `tasks-core`'s `pollUntil` / `pollGate` + injected-port pattern
  (ADR-0014), the same shape as `slack.awaitReaction` / `email.awaitReply` /
  `discord.awaitButton` / `*.mergeWhenGreen`.
- **No duplication across packs:** blob storage vs `cloudflare.uploadToR2`, `tasks-render-kv` vs
  Cloudflare Workers KV, embeddings (`tasks-llm` vs a future `tasks-embed`) — flagged inline;
  one home per capability.
- **Build order:** the reads/searches and signature-verify tasks are the highest leverage,
  then the first-party `tasks-render-postgres` / `tasks-render-kv` data-plane packs (unlock stateful
  pipelines), with the `tasks-render` control-plane pack last.
