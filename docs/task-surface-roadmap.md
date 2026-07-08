# Task Surface Roadmap

Most packs shipped with a thin 3–5 task surface — enough to prove the contract and anchor
a demo, not enough to be a package a dev reaches for by default. This doc defines the
**target surface** for each package: the full set of tasks it should expose to feel
complete for the common workflows (roughly 8–14 tasks each — full CRUD + list/search + the
key vendor actions), without mirroring the entire vendor SDK.

Legend: **✅ shipped** · **⬜ to build**. When built, each task follows the same contract
([`AGENTS.md`](../AGENTS.md)): port-injected, `*Impl` + wrapped task, JSON DTOs, baked-in
retry, lazy creds, and a hermetic test. New writes ship with their matching read. Cross-pack
overlaps are flagged rather than duplicated.

---

## Capability packages

### tasks-llm
| Task | Status | Note |
| --- | --- | --- |
| `llm.classify` | ✅ | |
| `llm.summarize` | ✅ | |
| `llm.complete` | ✅ | |
| `llm.extract` | ⬜ | Structured extraction to a caller JSON schema — the most-reused LLM primitive. |
| `llm.chat` | ⬜ | Multi-turn chat as a durable task. |
| `llm.rerank` | ⬜ | Reorder candidates by relevance (retrieval half of RAG). |
| `llm.moderate` | ⬜ | Safety/policy classification. |
| `llm.translate` | ⬜ | Translate text between languages. |

### tasks-scrape
| Task | Status | Note |
| --- | --- | --- |
| `scrape.fetch` | ✅ | |
| `scrape.extract` | ✅ | |
| `scrape.toMarkdown` | ⬜ | Fetch + readability → clean markdown (RAG/agent input format). |
| `scrape.crawl` | ⬜ | Bounded multi-page crawl; per-URL durable fan-out. |
| `scrape.extractLinks` | ⬜ | Pull links to feed a crawl/audit. |
| `scrape.screenshot` | ⬜ | Visual capture (Browserbase/Firecrawl driver). |
| `scrape.extractMetadata` | ⬜ | Title/OG/meta tags. |
| `scrape.sitemap` | ⬜ | Seed a crawl from sitemap.xml. |

### tasks-http  *(keep lean — an escape hatch, not a client lib)*
| Task | Status | Note |
| --- | --- | --- |
| `http.request` | ✅ | |
| `http.poll` | ✅ | |
| `http.webhookVerify` | ✅ | |
| `http.graphql` | ⬜ | GraphQL query/mutation with variables. |
| `http.paginate` | ⬜ | Follow cursor/`Link` pagination and accumulate. |
| `http.download` | ⬜ | Stream a URL to `tasks-storage` (compose, don't duplicate). |

### tasks-email  *(capability — needs a 2nd driver)*
| Task | Status | Note |
| --- | --- | --- |
| `email.send` | ✅ | |
| `email.template` | ✅ | |
| `email.awaitReply` | ✅ | |
| **SendGrid driver** | ⬜ | 2nd real driver via `EMAIL_PROVIDER` — honors the ≥2-driver capability rule. |
| `email.sendBatch` | ⬜ | Bulk send with per-recipient substitutions. |
| `email.addContact` | ⬜ | Manage audiences/lists. |
| `email.getDeliveryStatus` | ⬜ | Poll delivery/bounce (durable). |

### tasks-agent
| Task | Status | Note |
| --- | --- | --- |
| `agent.plan` | ✅ | |
| `agent.step` | ✅ | |
| `agent.reflect` | ✅ | |
| `agent.loop` | ✅ | |
| `agent.runTool` | ⬜ | Execute one named tool as its own durable subtask. |
| `agent.compressHistory` | ⬜ | Summarize the ReAct trace to fit context. |
| `agent.route` | ⬜ | Pick a tool-set/sub-workflow from the goal. |
| `agent.memory` | ⬜ | KV-backed scratchpad across runs (composes `tasks-keyvalue`). |

---

## Dev-tools brand packages

### tasks-github
| Task | Status | Note |
| --- | --- | --- |
| `github.listNewIssues` · `applyLabels` · `openPR` · `reviewPR` · `mergeWhenGreen` · `dispatchWorkflow` · `searchCode` | ✅ | shipped |
| `github.createIssue` | ⬜ | |
| `github.getIssue` | ⬜ | |
| `github.commentOnIssue` | ⬜ | |
| `github.updateIssue` | ⬜ | State/body/assignees. |
| `github.getPR` | ⬜ | Read PR state/diff for review. |
| `github.getFileContents` | ⬜ | Agentic-coding read. |
| `github.commitFile` | ⬜ | Agentic-coding write (read → edit → PR). |

### tasks-slack
| Task | Status | Note |
| --- | --- | --- |
| `slack.postMessage` · `openThread` · `updateMessage` · `awaitReaction` · `uploadFile` | ✅ | shipped |
| `slack.awaitReply` | ⬜ | Durable wait on a threaded text reply. |
| `slack.addReaction` | ⬜ | Ack patterns. |
| `slack.scheduleMessage` | ⬜ | Send later. |
| `slack.listChannelHistory` | ⬜ | Read context before acting. |
| `slack.getPermalink` | ⬜ | Deep-link a message elsewhere. |

### tasks-linear
| Task | Status | Note |
| --- | --- | --- |
| `linear.createIssue` · `moveIssue` · `commentOnIssue` · `listCycleIssues` · `linkPR` | ✅ | shipped |
| `linear.getIssue` | ⬜ | |
| `linear.searchIssues` | ⬜ | Filter-based; dedupe before create. |
| `linear.assignIssue` | ⬜ | |
| `linear.setPriority` | ⬜ | |
| `linear.addLabel` | ⬜ | |
| `linear.listTeams` | ⬜ | Discover `teamId`. |
| `linear.createProject` | ⬜ | Project-level automation. |

### tasks-jira
| Task | Status | Note |
| --- | --- | --- |
| `jira.createIssue` · `transition` · `comment` · `jql` | ✅ | shipped |
| `jira.getIssue` | ⬜ | |
| `jira.updateIssue` | ⬜ | Fields. |
| `jira.assignIssue` | ⬜ | |
| `jira.listTransitions` | ⬜ | Discover valid transitions. |
| `jira.linkIssues` | ⬜ | Relate duplicates/blockers. |
| `jira.addAttachment` | ⬜ | |

### tasks-gitlab
| Task | Status | Note |
| --- | --- | --- |
| `gitlab.listMergeRequests` · `mergeWhenGreen` · `createIssue` · `comment` | ✅ | shipped |
| `gitlab.createMergeRequest` | ⬜ | |
| `gitlab.getMergeRequest` | ⬜ | |
| `gitlab.triggerPipeline` | ⬜ | |
| `gitlab.getPipelineStatus` | ⬜ | |
| `gitlab.getIssue` | ⬜ | |
| `gitlab.closeIssue` | ⬜ | |

### tasks-sentry
| Task | Status | Note |
| --- | --- | --- |
| `sentry.listNewErrors` · `getIssue` · `resolveIssue` · `assignIssue` | ✅ | shipped |
| `sentry.getLatestEvent` | ⬜ | Stacktrace/context for LLM triage. |
| `sentry.ignoreIssue` | ⬜ | Mute noisy groups. |
| `sentry.addComment` | ⬜ | Annotate during triage. |
| `sentry.listEvents` | ⬜ | Events of an issue. |
| `sentry.listProjects` | ⬜ | Discovery. |

### tasks-pagerduty
| Task | Status | Note |
| --- | --- | --- |
| `pagerduty.trigger` · `acknowledge` · `resolve` · `addNote` | ✅ | shipped |
| `pagerduty.listIncidents` | ⬜ | |
| `pagerduty.getIncident` | ⬜ | |
| `pagerduty.assignIncident` | ⬜ | |
| `pagerduty.listOnCall` | ⬜ | Who to notify. |
| `pagerduty.snooze` | ⬜ | |

### tasks-figma
| Task | Status | Note |
| --- | --- | --- |
| `figma.getFile` · `exportFrame` · `listComments` | ✅ | shipped |
| `figma.postComment` | ⬜ | Write feedback back into the file. |
| `figma.getFileNodes` | ⬜ | Fetch specific nodes. |
| `figma.getComponents` | ⬜ | Design-system inventory. |
| `figma.getStyles` | ⬜ | |
| `figma.getVersions` | ⬜ | |

---

## Product / SaaS brand packages

### tasks-stripe
| Task | Status | Note |
| --- | --- | --- |
| `stripe.getFailedInvoice` · `retryCharge` · `dunningStep` · `refund` | ✅ | shipped |
| `stripe.verifyWebhook` | ⬜ | Signature verify — the front door for Stripe workflows. |
| `stripe.getCustomer` | ⬜ | |
| `stripe.createCustomer` | ⬜ | |
| `stripe.listSubscriptions` | ⬜ | |
| `stripe.cancelSubscription` | ⬜ | |
| `stripe.createInvoice` | ⬜ | |
| `stripe.createPaymentIntent` | ⬜ | |
| `stripe.createCheckoutSession` | ⬜ | Hosted checkout link. |

### tasks-notion
| Task | Status | Note |
| --- | --- | --- |
| `notion.queryDatabase` · `upsertPage` · `appendBlock` · `pageToMarkdown` | ✅ | shipped |
| `notion.getPage` | ⬜ | Properties/metadata. |
| `notion.search` | ⬜ | Find by title; dedupe before upsert. |
| `notion.updateProperties` | ⬜ | Update row fields without rewriting body. |
| `notion.createDatabase` | ⬜ | Bootstrap a tracker. |
| `notion.archivePage` | ⬜ | Cleanup. |
| `notion.listUsers` | ⬜ | Resolve assignees. |

### tasks-intercom
| Task | Status | Note |
| --- | --- | --- |
| `intercom.getConversation` · `reply` · `tagUser` · `createTicket` | ✅ | shipped |
| `intercom.searchConversations` | ⬜ | Find conversations to act on. |
| `intercom.assignConversation` | ⬜ | Route. |
| `intercom.closeConversation` | ⬜ | Lifecycle. |
| `intercom.getContact` | ⬜ | |
| `intercom.updateContact` | ⬜ | Enrichment. |
| `intercom.addNote` | ⬜ | Internal annotation. |

### tasks-hubspot
| Task | Status | Note |
| --- | --- | --- |
| `hubspot.upsertContact` · `logActivity` · `createDeal` | ✅ | shipped |
| `hubspot.getContact` | ⬜ | |
| `hubspot.searchContacts` | ⬜ | Read/dedupe before write. |
| `hubspot.updateDeal` | ⬜ | |
| `hubspot.moveDealStage` | ⬜ | |
| `hubspot.createCompany` | ⬜ | |
| `hubspot.createTask` | ⬜ | Follow-up automation. |
| `hubspot.addToList` | ⬜ | Segmentation. |

### tasks-shopify
| Task | Status | Note |
| --- | --- | --- |
| `shopify.getOrder` · `listOrders` · `fulfillOrder` · `updateInventory` | ✅ | shipped |
| `shopify.refundOrder` | ⬜ | Money-path complement to fulfill. |
| `shopify.cancelOrder` | ⬜ | |
| `shopify.getProduct` | ⬜ | |
| `shopify.listProducts` | ⬜ | |
| `shopify.createProduct` | ⬜ | |
| `shopify.updateProduct` | ⬜ | |
| `shopify.getCustomer` | ⬜ | |
| `shopify.searchCustomers` | ⬜ | |

---

## Productivity (Google Workspace) brand packages

### tasks-gmail
| Task | Status | Note |
| --- | --- | --- |
| `gmail.search` · `draft` · `label` · `send` | ✅ | shipped |
| `gmail.getMessage` | ⬜ | Full body (search returns metadata only). |
| `gmail.getThread` | ⬜ | |
| `gmail.reply` | ⬜ | In-thread reply. |
| `gmail.forward` | ⬜ | |
| `gmail.createLabel` | ⬜ | |
| `gmail.archive` | ⬜ | |
| `gmail.trash` | ⬜ | |
| `gmail.awaitReply` | ⬜ | Durable wait for a human email reply. |

### tasks-gcal
| Task | Status | Note |
| --- | --- | --- |
| `gcal.createEvent` · `suggestTime` · `respond` · `listEvents` | ✅ | shipped |
| `gcal.updateEvent` | ⬜ | Reschedule/edit. |
| `gcal.deleteEvent` | ⬜ | Cancel. |
| `gcal.getEvent` | ⬜ | |
| `gcal.findFreeBusy` | ⬜ | Free/busy across attendees. |
| `gcal.quickAdd` | ⬜ | Natural-language create. |

### tasks-gdrive
| Task | Status | Note |
| --- | --- | --- |
| `gdrive.upload` · `search` · `export` | ✅ | shipped |
| `gdrive.getFile` | ⬜ | Metadata. |
| `gdrive.download` | ⬜ | Content. |
| `gdrive.share` | ⬜ | Permissions — essential for hand-off. |
| `gdrive.createFolder` | ⬜ | |
| `gdrive.move` | ⬜ | |
| `gdrive.copy` | ⬜ | |
| `gdrive.delete` | ⬜ | |

---

## Infra brand packages

### tasks-cloudflare
| Task | Status | Note |
| --- | --- | --- |
| `cloudflare.purgeCache` · `dnsUpsert` · `deployWorker` | ✅ | shipped |
| `cloudflare.listDnsRecords` | ⬜ | |
| `cloudflare.deleteDnsRecord` | ⬜ | |
| `cloudflare.workersKvPut` | ⬜ | Edge state (distinct from `tasks-keyvalue`). |
| `cloudflare.workersKvGet` | ⬜ | |
| `cloudflare.uploadToR2` | ⬜ | Prefer `tasks-storage` unless CF-specific. |

---

## Cross-cutting notes

- **Reads for writes / discovery** are the bulk of the additions — dedupe-before-create,
  read-after-write, and `list*` tasks so callers stop hardcoding ids.
- **Durable waits** (`slack.awaitReply`, `gmail.awaitReply`) reuse the poll-with-retry +
  injected-port pattern from `slack.awaitReaction` / `email.awaitReply` / `discord.awaitButton`.
- **No duplication across packs:** storage vs `cloudflare.uploadToR2`, KV vs Workers KV,
  embeddings (`tasks-llm` vs a future `tasks-embed`) — flagged inline; one home per capability.
- **Build order:** the reads/searches and signature-verify tasks are the highest leverage;
  everything here is worth building, sequenced by which demos and real workflows need it first.
