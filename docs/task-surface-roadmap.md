# Task Surface Roadmap

Most packs shipped with a thin 3–5 task surface — enough to prove the contract and
anchor a demo, not enough to be a package a dev reaches for by default. This doc
enumerates, per package, the **shipped** tasks and a **curated** set of high-value
additions that would make each pack genuinely useful.

It is a backlog, not a sprint. Priorities:

| Mark | Meaning |
| --- | --- |
| **P1** | Build next — closes an obvious gap the demos already bump into (reads for existing writes, the missing half of a pair). |
| **P2** | Soon — clearly useful, no demo blocked on it yet. |
| **P3** | Later — nice to have / niche. |

Scope discipline (per [`AGENTS.md`](../AGENTS.md) and [`catalog.md`](../catalog.md)):
these are curated by dev-value, **not** exhaustive API coverage. A pack should feel
complete for the 80% workflow, not mirror the whole vendor SDK. Cross-package overlaps
are flagged rather than duplicated. When built, each task follows the same contract
(port-injected, `*Impl` + wrapped task, JSON DTOs, baked-in retry, lazy creds) and gets
a hermetic test; new writes should ship with the matching read.

---

## Capability packages

### tasks-llm  *(shipped: classify, summarize, complete)*
| Proposed | P | Why |
| --- | --- | --- |
| `llm.extract` | P1 | Structured extraction to a caller-supplied JSON schema. The single most-reused LLM primitive; underpins triage/enrichment/RAG. |
| `llm.chat` | P1 | Multi-turn chat as a first-class durable task (today `chat` is an internal helper). |
| `llm.rerank` | P2 | Reorder candidates by relevance — the retrieval half of RAG. |
| `llm.moderate` | P2 | Safety/policy classification before acting on user text. |
| `llm.translate` | P3 | Straightforward, occasionally essential. |

### tasks-scrape  *(shipped: fetch, extract)*
| Proposed | P | Why |
| --- | --- | --- |
| `scrape.toMarkdown` | P1 | Fetch + readability → clean markdown. The input format RAG/agents actually want. |
| `scrape.crawl` | P1 | Bounded multi-page crawl (catalog-listed); fan-out per URL as durable runs. |
| `scrape.extractLinks` | P2 | Feed a crawl or a link audit. |
| `scrape.screenshot` | P2 | Visual capture (Browserbase/Firecrawl driver). |
| `scrape.sitemap` | P3 | Seed a crawl from sitemap.xml. |

### tasks-http  *(shipped: request, poll, webhookVerify)*
| Proposed | P | Why |
| --- | --- | --- |
| `http.paginate` | P2 | Follow cursor/`Link` pagination and accumulate — the tedious part of REST. |
| `http.graphql` | P2 | First-class GraphQL query/mutation with variables. |
| `http.download` | P3 | Stream a URL to `tasks-storage` (compose, don't duplicate). |

Keep this one lean — it's the universal escape hatch, not a client library.

### tasks-email  *(shipped: send, template, awaitReply)*
| Proposed | P | Why |
| --- | --- | --- |
| **SendGrid driver** | P1 | Second real driver to honestly justify the capability abstraction (catalog's ≥2-driver rule). |
| `email.sendBatch` | P2 | Bulk send with per-recipient substitutions. |
| `email.manageAudience` | P2 | Add/remove contacts (Resend audiences / SendGrid lists). |
| `email.getDeliveryStatus` | P2 | Poll delivery/bounce state (durable). |

### tasks-agent  *(shipped: plan, step, reflect, loop)*
| Proposed | P | Why |
| --- | --- | --- |
| `agent.runTool` | P2 | Execute one named tool as its own durable subtask (finer lineage than `loop`). |
| `agent.compressHistory` | P2 | Summarize the ReAct trace to fit context on long loops. |
| `agent.route` | P2 | Pick a sub-workflow/tool-set from the goal (router pattern). |
| `agent.memory` | P3 | KV-backed scratchpad across runs (composes `tasks-keyvalue`). |

---

## Dev-tools brand packages

### tasks-github  *(shipped: listNewIssues, applyLabels, openPR, reviewPR, mergeWhenGreen, dispatchWorkflow, searchCode)*
| Proposed | P | Why |
| --- | --- | --- |
| `github.createIssue` | P1 | The obvious missing write next to `applyLabels`. |
| `github.commentOnIssue` | P1 | Triage/automation needs to comment. |
| `github.updateIssue` | P1 | Close/reopen/edit (state + body + assignees). |
| `github.getPR` / `github.listPRFiles` | P2 | Reads that feed `reviewPR`/LLM review. |
| `github.getFileContents` / `github.commitFile` | P2 | Agentic-coding substrate (read → edit → PR). |
| `github.createRelease` | P2 | Release automation. |
| `github.requestReviewers` | P3 | Round out PR flow. |

### tasks-slack  *(shipped: postMessage, openThread, updateMessage, awaitReaction, uploadFile)*
| Proposed | P | Why |
| --- | --- | --- |
| `slack.awaitReply` | P1 | Durable wait on a threaded text reply (not just a reaction) — richer human-in-the-loop. |
| `slack.addReaction` | P2 | Ack/acknowledge patterns. |
| `slack.scheduleMessage` | P2 | Send later (digests, reminders). |
| `slack.listChannelHistory` | P2 | Read context before acting. |
| `slack.getPermalink` | P3 | Deep-link a message into other tools. |

### tasks-linear  *(shipped: createIssue, moveIssue, commentOnIssue, listCycleIssues, linkPR)*
| Proposed | P | Why |
| --- | --- | --- |
| `linear.getIssue` | P1 | Read the issue you just created/moved. |
| `linear.searchIssues` | P1 | Filter-based lookup (dedupe before create). |
| `linear.assignIssue` | P1 | Routing. |
| `linear.listTeams` / `linear.listLabels` | P2 | Discover `teamId`/`labelId` (today callers must know them). |
| `linear.setPriority` | P2 | Triage. |
| `linear.createProject` / `listProjects` | P3 | Project-level automation. |

### tasks-jira  *(shipped: createIssue, transition, comment, jql)*
| Proposed | P | Why |
| --- | --- | --- |
| `jira.getIssue` | P1 | Read back created/updated issues. |
| `jira.updateIssue` | P1 | Edit fields (summary/description/labels/priority). |
| `jira.assignIssue` | P1 | Routing. |
| `jira.listTransitions` | P2 | Discover valid transitions (today `transition` guesses). |
| `jira.linkIssues` | P2 | Relate duplicates/blockers. |
| `jira.addAttachment` | P3 | Attach logs/screenshots. |

### tasks-gitlab  *(shipped: listMergeRequests, mergeWhenGreen, createIssue, comment)*
| Proposed | P | Why |
| --- | --- | --- |
| `gitlab.createMergeRequest` | P1 | The write half next to `mergeWhenGreen`. |
| `gitlab.getMergeRequest` | P2 | Read MR state/diffs. |
| `gitlab.triggerPipeline` / `getPipelineStatus` | P2 | CI orchestration (mirror `github.dispatchWorkflow`). |
| `gitlab.closeIssue` / `transitionIssue` | P2 | Issue lifecycle. |
| `gitlab.addLabel` | P3 | Triage. |

### tasks-sentry  *(shipped: listNewErrors, getIssue, resolveIssue, assignIssue)*
| Proposed | P | Why |
| --- | --- | --- |
| `sentry.getLatestEvent` | P1 | Pull the stacktrace/context an LLM needs to triage (the incident demo wants this). |
| `sentry.ignoreIssue` | P2 | Mute noisy groups. |
| `sentry.addComment` | P2 | Annotate during triage. |
| `sentry.listProjects` | P3 | Discovery. |
| `sentry.createRelease` | P3 | Release health tracking. |

### tasks-pagerduty  *(shipped: trigger, acknowledge, resolve, addNote)*
| Proposed | P | Why |
| --- | --- | --- |
| `pagerduty.listIncidents` | P1 | See what's open before paging. |
| `pagerduty.listOnCall` | P2 | Know who to notify. |
| `pagerduty.assignIncident` | P2 | Route to the right responder. |
| `pagerduty.getIncident` | P2 | Read status/details. |
| `pagerduty.snooze` | P3 | Defer low-priority pages. |

### tasks-figma  *(shipped: getFile, exportFrame, listComments)*
| Proposed | P | Why |
| --- | --- | --- |
| `figma.postComment` | P1 | Close the loop — write feedback back into the file. |
| `figma.getFileNodes` | P2 | Fetch specific nodes (targeted export/handoff). |
| `figma.getComponents` | P2 | Design-system inventory. |
| `figma.getVersions` | P3 | Track file history. |

---

## Product / SaaS brand packages

### tasks-stripe  *(shipped: getFailedInvoice, retryCharge, dunningStep, refund)*
| Proposed | P | Why |
| --- | --- | --- |
| `stripe.verifyWebhook` | P1 | Signature verification — the front door for any Stripe-driven workflow. |
| `stripe.getCustomer` / `createCustomer` | P1 | Core object every flow touches. |
| `stripe.listSubscriptions` / `cancelSubscription` | P1 | Subscription lifecycle (churn/dunning). |
| `stripe.createInvoice` / `finalizeInvoice` | P2 | Billing automation. |
| `stripe.createPaymentIntent` | P2 | Charge flows. |
| `stripe.createCheckoutSession` | P2 | Hosted checkout links. |

### tasks-notion  *(shipped: queryDatabase, upsertPage, appendBlock, pageToMarkdown)*
| Proposed | P | Why |
| --- | --- | --- |
| `notion.getPage` | P1 | Read a page's properties/metadata. |
| `notion.search` | P1 | Find pages/databases by title (dedupe before upsert). |
| `notion.updateProperties` | P1 | Update DB row fields without rewriting the body. |
| `notion.createDatabase` | P2 | Bootstrap a tracker from a workflow. |
| `notion.archivePage` | P2 | Cleanup/lifecycle. |
| `notion.listUsers` | P3 | Resolve assignees. |

### tasks-intercom  *(shipped: getConversation, reply, tagUser, createTicket)*
| Proposed | P | Why |
| --- | --- | --- |
| `intercom.searchConversations` | P1 | Find conversations to act on (the support demo wants a source). |
| `intercom.assignConversation` | P1 | Route to a teammate/team. |
| `intercom.closeConversation` / `snooze` | P1 | Lifecycle. |
| `intercom.getContact` / `updateContact` | P2 | Enrichment. |
| `intercom.addNote` | P2 | Internal annotation. |

### tasks-hubspot  *(shipped: upsertContact, logActivity, createDeal)*
| Proposed | P | Why |
| --- | --- | --- |
| `hubspot.searchContacts` / `getContact` | P1 | Read before write; dedupe. |
| `hubspot.updateDeal` / `moveDealStage` | P1 | The write half next to `createDeal`. |
| `hubspot.createCompany` / `associate` | P2 | Company/contact graph. |
| `hubspot.createTask` | P2 | Follow-up automation. |
| `hubspot.addToList` | P2 | Segmentation. |

### tasks-shopify  *(shipped: getOrder, listOrders, fulfillOrder, updateInventory)*
| Proposed | P | Why |
| --- | --- | --- |
| `shopify.refundOrder` | P1 | The obvious money-path complement to fulfill. |
| `shopify.cancelOrder` | P2 | Order lifecycle. |
| `shopify.getProduct` / `updateProduct` / `createProduct` | P2 | Catalog ops. |
| `shopify.searchCustomers` / `getCustomer` | P2 | CRM-lite. |
| `shopify.createDiscount` | P3 | Promotions. |

---

## Productivity (Google Workspace) brand packages

### tasks-gmail  *(shipped: search, draft, label, send)*
| Proposed | P | Why |
| --- | --- | --- |
| `gmail.getMessage` / `getThread` | P1 | Read full bodies (search returns metadata only). |
| `gmail.reply` | P1 | Reply in-thread (the natural next action after triage). |
| `gmail.archive` / `trash` | P2 | Inbox cleanup. |
| `gmail.createLabel` | P2 | Set up taxonomy before labeling. |
| `gmail.awaitReply` | P2 | Durable wait for a human email reply (mirror `email.awaitReply`). |

### tasks-gcal  *(shipped: createEvent, suggestTime, respond, listEvents)*
| Proposed | P | Why |
| --- | --- | --- |
| `gcal.updateEvent` | P1 | Reschedule/edit — obvious complement to create. |
| `gcal.deleteEvent` | P1 | Cancel. |
| `gcal.getEvent` | P2 | Read a single event. |
| `gcal.findFreeBusy` | P2 | Free/busy across multiple attendees (better `suggestTime`). |
| `gcal.quickAdd` | P3 | Natural-language event creation. |

### tasks-gdrive  *(shipped: upload, search, export)*
| Proposed | P | Why |
| --- | --- | --- |
| `gdrive.getFile` / `download` | P1 | Read back what you uploaded/found. |
| `gdrive.share` | P1 | Set permissions — essential for hand-off workflows. |
| `gdrive.createFolder` | P2 | Organize outputs. |
| `gdrive.move` / `copy` | P2 | File management. |
| `gdrive.delete` | P2 | Cleanup. |

---

## Infra brand packages

### tasks-cloudflare  *(shipped: purgeCache, dnsUpsert, deployWorker)*
| Proposed | P | Why |
| --- | --- | --- |
| `cloudflare.listDnsRecords` / `deleteDnsRecord` | P2 | Round out DNS management (read + delete next to upsert). |
| `cloudflare.workersKvPut` / `Get` | P2 | Edge state (note: overlaps `tasks-keyvalue` semantics — Workers KV is a distinct store). |
| `cloudflare.uploadToR2` | P2 | R2 object storage (overlaps `tasks-storage`'s S3 driver — prefer `tasks-storage` unless CF-specific). |
| `cloudflare.tailWorkerLogs` | P3 | Observability. |

---

## Cross-cutting notes

- **Reads for writes.** The most common gap is a write task with no matching read
  (`createIssue` without `getIssue`, `createDeal` without `getContact`). P1s above are
  mostly these — they unblock dedupe-before-create and read-after-write in real workflows.
- **Discovery tasks.** Several packs make callers hardcode ids (`teamId`, transition
  names, label ids). The `list*` P1/P2s remove that friction.
- **Durable waits.** New `await*` tasks (`slack.awaitReply`, `gmail.awaitReply`) reuse the
  established poll-with-retry + injected-port pattern ([ADR-0012] neighbours).
- **Don't duplicate across packs.** Storage (`tasks-storage`) vs `cloudflare.uploadToR2`,
  KV (`tasks-keyvalue`) vs Workers KV, embeddings (`tasks-llm` vs a future `tasks-embed`) —
  flagged inline; pick one home per capability.
