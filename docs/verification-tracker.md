# Verification Tracker

Open work: [live-testing backlog](https://github.com/render-lab/render-tasks/issues/26) contains per-task checklists, missing
accounts/credentials, test resources, and completion criteria. See also the
[sister-repo backlog](https://github.com/render-lab/render-tasks-python/issues/1). Jira and Cloudflare live checks are deferred
until test accounts are available; no account setup is required now.

Tracks how far each task has been *proven to work*, beyond the code compiling.

Three independent levels — a task can have the first two and still not be trusted
until the third:

| Mark | Level | Meaning |
| --- | --- | --- |
| ✅ | **Unit (Tier 1)** | Hermetic vitest test with a fake at the port boundary — no secrets, no network. Gates `pnpm -r test`. |
| ✅ | **Live test written (Tier 2)** | A `*.live.test.ts` exists (guarded by `RUN_LIVE`), but has **not** been run against the real API yet. |
| ✅ | **E2E verified** | Actually run against the real service (via an example workflow or a live test) and observed working. **This is the column that matters for "does it really work."** |

> **How to promote a task to E2E verified:** run the example that composes it
> (or its `pnpm test:live` with real creds), confirm the real-world effect, then
> tick its **E2E** box here in the same PR.

## Summary

- **E2E verified: 10 tasks**, out of 518 across 47 packs — the `examples/issue-triage` path, plus `examples/deep-research` (`scrape.fetch`, `scrape.extract`, `llm.complete`, `notion.upsertPage`) and `github.getRepository` (GitHub App auth live test).
- Unit (Tier 1): every task, via 1,760 hermetic tests.
- Live tests written but unrun: every example except `issue-triage` and `deep-research` ships a `RUN_LIVE`-gated `*.live.test.ts` (19 of 21), and none of them has been run against real credentials.

> **New E2E coverage paths (pending a live run).** Four new examples now exercise the
> previously-uncovered packs — every pack has an example: `batch-pipeline`
> (**tasks-render-postgres**, **tasks-render-kv**, llm, scrape), `merge-train`
> (**tasks-gitlab**, render-kv, slack; + the gitlab **webhook adapter** via its
> trigger-server), `design-review` (**tasks-figma**, llm, slack), `edge-ops`
> (**tasks-cloudflare**, slack). Each ships a `RUN_LIVE`-gated live test; tick the E2E
> boxes for their tasks once run against real creds.
>
> Note: this table still lists the original ~86-task surface. The rest of the 518 shipped
> tasks (and the webhook adapters) are unit-tested and dev-server-registered but not
> enumerated here yet — that is a separate tracker-reconciliation pass. Nothing outside
> this table has been E2E verified either way.

Everything not ticked in **E2E** below is "compiles + unit-tested, not yet run for real."

---

## Task packages

Legend per row: **Unit** · **E2E** (blank = not yet). "Via" names the example that verified it.

### tasks-llm
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `llm.classify` | ✅ | ✅ | issue-triage |
| `llm.summarize` | ✅ | ✅ | issue-triage |
| `llm.complete` | ✅ | ✅ | deep-research |

### tasks-github
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `github.listNewIssues` | ✅ | ✅ | issue-triage |
| `github.applyLabels` | ✅ | ✅ | issue-triage (write path; runs only when `DRY_RUN=false`) |
| `github.openPR` | ✅ | ⬜ | |
| `github.reviewPR` | ✅ | ⬜ | |
| `github.mergeWhenGreen` | ✅ | ⬜ | |
| `github.dispatchWorkflow` | ✅ | ⬜ | |
| `github.searchCode` | ✅ | ⬜ | |
| `github.getRepository` | ✅ | ✅ | appAuth live test (GitHub App auth) |
| `github.ensureOrganizationRepository` | ✅ | ⬜ | |
| `github.updateRepository` | ✅ | ⬜ | |
| `github.deleteRepository` | ✅ | ⬜ | |
| `github.listOrganizationRepositories` | ✅ | ⬜ | |
| `github.getBranch` | ✅ | ⬜ | |
| `github.commitFiles` | ✅ | ⬜ | |

GitHub App auth: `test/appAuth.live.test.ts` passed on 2026-09-26 against a real
GitHub App installed on one private test repository, with `GITHUB_TOKEN` unset.
The client read the repository, listed issues, and ran a code search as the app.
A wrong installation ID failed with status 404, and a partial app config failed
with the missing variable names. `addLabels` added a label, and the issue events
show the app's `[bot]` account as the actor. The same app and repository passed
the Python check in render-lab/render-tasks-python#6. The 401 retry after a new
token and the refresh before expiry have hermetic coverage only. A hosted run
of `examples/issue-triage` with app auth has not been done.

### tasks-slack
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `slack.postMessage` | ✅ | ✅ | issue-triage |
| `slack.openThread` | ✅ | ⬜ | |
| `slack.updateMessage` | ✅ | ⬜ | |
| `slack.awaitReaction` | ✅ | ⬜ | (approval-gate) |
| `slack.uploadFile` | ✅ | ⬜ | |

### tasks-notion
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `notion.queryDatabase` | ✅ | ⬜ | (deep-research) |
| `notion.queryDataSource` | ✅ | ⬜ | |
| `notion.upsertPage` | ✅ | ✅ | deep-research |
| `notion.appendBlock` | ✅ | ⬜ | (deep-research, durable-agent) |
| `notion.pageToMarkdown` | ✅ | ⬜ | (deep-research) |
| `notion.createComment` | ✅ | ⬜ | |
| `notion.listComments` | ✅ | ⬜ | |
| `notion.listBlocks` | ✅ | ⬜ | |

### tasks-sanity
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `sanity.query` | ✅ | ⬜ | (cms-content-enrich) |
| `sanity.getDocument` | ✅ | ⬜ | (cms-content-enrich) |
| `sanity.getDocuments` | ✅ | ⬜ | |
| `sanity.createDocument` | ✅ | ⬜ | |
| `sanity.patchDocument` | ✅ | ⬜ | (cms-content-enrich) |
| `sanity.deleteDocument` | ✅ | ⬜ | |
| `sanity.deleteByQuery` | ✅ | ⬜ | |
| `sanity.mutate` | ✅ | ⬜ | |
| `sanity.uploadAsset` | ✅ | ⬜ | |
| `sanity.deleteAsset` | ✅ | ⬜ | |
| webhooks: `sanityAdapter` | ✅ | ⬜ | |

### tasks-contentful
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `contentful.getEntries` | ✅ | ⬜ | |
| `contentful.getEntry` | ✅ | ⬜ | |
| `contentful.createEntry` | ✅ | ⬜ | |
| `contentful.updateEntry` | ✅ | ⬜ | |
| `contentful.publishEntry` | ✅ | ⬜ | |
| `contentful.unpublishEntry` | ✅ | ⬜ | |
| `contentful.deleteEntry` | ✅ | ⬜ | |
| `contentful.getAssets` | ✅ | ⬜ | |
| `contentful.createAsset` | ✅ | ⬜ | |
| `contentful.publishAsset` | ✅ | ⬜ | |
| `contentful.getContentTypes` | ✅ | ⬜ | |
| webhooks: `contentfulAdapter` | ✅ | ⬜ | |

### tasks-strapi
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `strapi.find` | ✅ | ⬜ | |
| `strapi.findOne` | ✅ | ⬜ | |
| `strapi.create` | ✅ | ⬜ | |
| `strapi.update` | ✅ | ⬜ | |
| `strapi.delete` | ✅ | ⬜ | |
| `strapi.upload` | ✅ | ⬜ | |
| `strapi.findMedia` | ✅ | ⬜ | |
| `strapi.deleteMedia` | ✅ | ⬜ | |
| webhooks: `strapiAdapter` | ✅ | ⬜ | |

### tasks-scrape
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `scrape.fetch` | ✅ | ✅ | deep-research |
| `scrape.extract` | ✅ | ✅ | deep-research |

### tasks-linear
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `linear.createIssue` | ✅ | ⬜ | (error-to-linear) |
| `linear.moveIssue` | ✅ | ⬜ | |
| `linear.commentOnIssue` | ✅ | ⬜ | |
| `linear.listCycleIssues` | ✅ | ⬜ | |
| `linear.linkPR` | ✅ | ⬜ | |

### tasks-stripe
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `stripe.getFailedInvoice` | ✅ | ⬜ | (dunning) |
| `stripe.retryCharge` | ✅ | ⬜ | |
| `stripe.dunningStep` | ✅ | ⬜ | (dunning) |
| `stripe.refund` | ✅ | ⬜ | |

### tasks-http
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `http.request` | ✅ | ⬜ | (durable-agent) |
| `http.poll` | ✅ | ⬜ | |
| `http.webhookVerify` | ✅ | ⬜ | |

### tasks-email
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `email.send` | ✅ | ⬜ | (order-ops) |
| `email.template` | ✅ | ⬜ | |
| `email.awaitReply` | ✅ | ⬜ | |

### tasks-agent
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `agent.plan` | ✅ | ⬜ | |
| `agent.step` | ✅ | ⬜ | (durable-agent) |
| `agent.reflect` | ✅ | ⬜ | |
| `agent.loop` | ✅ | ⬜ | (durable-agent) |

### tasks-sentry
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `sentry.listNewErrors` | ✅ | ⬜ | (incident-response) |
| `sentry.getIssue` | ✅ | ⬜ | |
| `sentry.resolveIssue` | ✅ | ⬜ | |
| `sentry.assignIssue` | ✅ | ⬜ | |

### tasks-pagerduty
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `pagerduty.trigger` | ✅ | ⬜ | (incident-response) |
| `pagerduty.acknowledge` | ✅ | ⬜ | |
| `pagerduty.resolve` | ✅ | ⬜ | |
| `pagerduty.addNote` | ✅ | ⬜ | |

### tasks-jira
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `jira.createIssue` | ✅ | ⬜ | (incident-response) |
| `jira.transition` | ✅ | ⬜ | |
| `jira.comment` | ✅ | ⬜ | |
| `jira.jql` | ✅ | ⬜ | |

### tasks-discord
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `discord.postMessage` | ✅ | ⬜ | (incident-response) |
| `discord.createThread` | ✅ | ⬜ | |
| `discord.awaitButton` | ✅ | ⬜ | |

### tasks-intercom
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `intercom.getConversation` | ✅ | ⬜ | (support-to-crm) |
| `intercom.reply` | ✅ | ⬜ | |
| `intercom.tagUser` | ✅ | ⬜ | |
| `intercom.createTicket` | ✅ | ⬜ | |

### tasks-hubspot
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `hubspot.upsertContact` | ✅ | ⬜ | (support-to-crm) |
| `hubspot.logActivity` | ✅ | ⬜ | (support-to-crm) |
| `hubspot.createDeal` | ✅ | ⬜ | |

### tasks-shopify
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `shopify.getOrder` | ✅ | ⬜ | (order-ops) |
| `shopify.listOrders` | ✅ | ⬜ | |
| `shopify.fulfillOrder` | ✅ | ⬜ | (order-ops) |
| `shopify.updateInventory` | ✅ | ⬜ | (order-ops) |

### tasks-gitlab
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `gitlab.listMergeRequests` | ✅ | ⬜ | |
| `gitlab.mergeWhenGreen` | ✅ | ⬜ | |
| `gitlab.createIssue` | ✅ | ⬜ | |
| `gitlab.comment` | ✅ | ⬜ | |

### tasks-figma
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `figma.getFile` | ✅ | ⬜ | |
| `figma.exportFrame` | ✅ | ⬜ | |
| `figma.listComments` | ✅ | ⬜ | |

### tasks-cloudflare
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `cloudflare.purgeCache` | ✅ | ⬜ | |
| `cloudflare.dnsUpsert` | ✅ | ⬜ | |
| `cloudflare.deployWorker` | ✅ | ⬜ | |

### tasks-gmail
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `gmail.search` | ✅ | ⬜ | (meeting-prep) |
| `gmail.draft` | ✅ | ⬜ | |
| `gmail.label` | ✅ | ⬜ | |
| `gmail.send` | ✅ | ⬜ | |

### tasks-gcal
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `gcal.createEvent` | ✅ | ⬜ | (meeting-prep) |
| `gcal.suggestTime` | ✅ | ⬜ | |
| `gcal.respond` | ✅ | ⬜ | |
| `gcal.listEvents` | ✅ | ⬜ | (meeting-prep) |

### tasks-gdrive
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `gdrive.upload` | ✅ | ⬜ | (meeting-prep) |
| `gdrive.search` | ✅ | ⬜ | |
| `gdrive.export` | ✅ | ⬜ | |

### tasks-render *(first-party control-plane — ADR-0015)*
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `render.getService` | ✅ | ⬜ | |
| `render.triggerDeploy` | ✅ | ⬜ | |
| `render.awaitDeploy` | ✅ | ⬜ | |
| `render.scaleService` | ✅ | ⬜ | |
| `render.suspendService` | ✅ | ⬜ | |
| `render.resumeService` | ✅ | ⬜ | |
| `render.provisionPostgres` | ✅ | ⬜ | |
| `render.provisionKeyValue` | ✅ | ⬜ | |
| `render.createPrivateService` | ✅ | ⬜ | |
| `render.ensureService` | ✅ | ⬜ | provisioning Phase-1 subtask (ADR-0025) |
| `render.provisionService` | ✅ | ⬜ | |
| `render.deleteResource` | ✅ | ⬜ | |
| `render.getDeployDiagnostics` | ✅ | ⬜ | |

### tasks-render-postgres *(first-party data plane — ADR-0015; pgvector ops per ADR-0028)*
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `postgres.setupVectorStore` | ✅ | ⬜ | |
| `postgres.upsertVectors` | ✅ | ⬜ | |
| `postgres.searchVectors` | ✅ | ⬜ | |
| `postgres.deleteVectors` | ✅ | ⬜ | |

---

## Example workflows

| Example | Composes | Tier 1 test | E2E run |
| --- | --- | --- | --- |
| `issue-triage` | github + llm + slack | ✅ | ✅ **verified** |
| `deep-research` | scrape + llm + notion | (n/a) | ✅ **verified** |
| `dunning` | stripe + slack | ✅ | ⬜ |
| `error-to-linear` | llm + linear + slack | ✅ | ⬜ |
| `approval-gate` | slack (awaitReaction) | ✅ | ⬜ |
| `durable-agent` | agent + llm + notion + http | ✅ | ⬜ |
| `incident-response` | sentry + llm + jira + pagerduty + discord + slack | ✅ | ⬜ |
| `support-to-crm` | intercom + llm + hubspot + slack | ✅ | ⬜ |
| `meeting-prep` | gmail + llm + gdrive + gcal | ✅ | ⬜ |
| `order-ops` | shopify + email + slack | ✅ | ⬜ |
| `cms-content-enrich` | sanity + llm | ✅ | ⬜ |
