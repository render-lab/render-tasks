# Render Tasks — Package Catalog

The candidate task packages for the workflow stdlib. This is the idea backlog behind
[proposal.md](proposal.md): what to build, in what order, and *why each one earns its place*.

Lens for the whole catalog: **things developers would love** — the tools they live in
(Linear, Notion, GitHub) and the agent-focused primitives that make Render Workflows the
obvious place to run durable, composable automation.

> **Where this landed.** 47 packs have shipped, well past the "start with 5–10" line below.
> The ✅ marks are current; the priority marks on everything else are the original
> sequencing argument, kept because the reasoning still applies to what comes next.
>
> **Deepening existing packs:** this catalog is about *which packages* to build. For the
> per-package **task surface** — the shipped tasks plus curated high-value additions that
> make each thin pack genuinely useful — see
> [`docs/task-surface-roadmap.md`](docs/task-surface-roadmap.md).

## The one rule that decides a package's shape

> **Default to a vendor (brand) package — one pack per product.** Build a *capability*
> package (swappable drivers behind one surface) only for a short, enumerated list of
> commodities. ([ADR-0013](docs/adr/0013-vendor-first-package-shape.md))

Decide with one tell: **do people *choose* this tool, or *swap* it?**

- **Choose it** — for its differentiated features, or because there's a partnership to be had
  → **vendor/brand pack** (`tasks-elevenlabs`, `tasks-firecrawl`, `notion.upsertPage`,
  `stripe.dunningStep`). Full-fidelity to that product's object model; a clean unit a vendor
  can co-market and even co-maintain.
- **Swap it** freely because it's a commodity with an honest shared interface → **capability
  pack**. This is the *exception*, and the list is closed: `tasks-llm`, `tasks-embed`,
  `tasks-storage`, `tasks-http`, `tasks-scrape` (plain fetch), plus orchestration primitives
  with no vendor to name (`tasks-agent`, `tasks-eval`, `tasks-mcp`, native `tasks-rag`).
  Transactional comms (email/SMS/push) are **not** here — they're vendor-first (ADR-0016).
- **Run it on Render** → **first-party pack** (`tasks-render-postgres`, `tasks-render-kv`, `tasks-render`
  control-plane). Render's own primitives own the zero-config private-network connection;
  they supersede the generic `tasks-postgres` / `tasks-keyvalue` (ADR-0015).

Corollary: **differentiated agentic tools are vendor packs, not drivers.** Firecrawl is
`tasks-firecrawl`, not a driver inside `tasks-scrape`; ElevenLabs is `tasks-elevenlabs`, not a
driver inside a `voice` capability. A vendor that also offers a commodity endpoint keeps that
endpoint in the capability pack (OpenAI's chat/embeddings live in `tasks-llm` / `tasks-embed`)
while its differentiated products get their own vendor packs. `tasks-llm` is the reference
capability exception (Anthropic ↔ OpenAI, zero workflow changes); `tasks-github` /
`tasks-slack` / `tasks-stripe` are the reference vendor packs.

## What a package must ship (the contract)

Every package follows the same rules (full detail in the [README](README.md#the-package-contract)):

- `@renderinc/sdk` is a **peer dependency** accepting any 1.x (single shared `TaskRegistry`); vendor SDKs are regular deps, encapsulated inside task functions.
- **Namespaced task names** (`namespace.taskName`), one task per file.
- **JSON-serializable DTOs** in and out — never a vendor SDK object across a task boundary.
- **Wrapped task + raw `*Impl`** exported per operation (wrap / reuse-impl / eject).
- **Documented env contract** per package.
- **Vendor-appropriate retry** baked in; vendor SDK retries off.

## Priority legend

| Mark | Meaning |
| --- | --- |
| ✅ | Shipped in this repo |
| **P0** | Build next — highest leverage |
| **P1** | Soon — strong dev-love or unlocks a demo |
| **P2** | Later — valuable, not urgent |
| **P3** | Wishlist / exotic — the "go crazy" shelf |

Kind = **brand** (product-specific object model) or **cap** (capability, swappable drivers).

---

## 1. Dev tools devs live in

The daily-driver surface. High "I want this," mostly brand packages.

| Package | Kind | Namespace · tasks | Providers | Priority | Demo it unlocks |
| --- | --- | --- | --- | --- | --- |
| `tasks-llm` | cap | `llm.classify/summarize/complete/chat` | Anthropic, OpenAI-compatible | ✅ | issue-triage |
| `tasks-github` | brand | `github.listNewIssues/applyLabels` (+`openPR/reviewPR/mergeWhenGreen/dispatchWorkflow/searchCode`) | Octokit | ✅ / P1 extend | issue-triage; PR automation |
| `tasks-slack` | brand | `slack.postMessage` (+`openThread/updateMessage/awaitReaction/uploadFile`) | webhook / Web API | ✅ / P1 extend | digests; `awaitReaction` = durable human approval |
| `tasks-notion` | brand | `notion.queryDatabase/upsertPage/appendBlock/pageToMarkdown` | Notion API | ✅ | deep-research → living Notion doc; triage digest → table |
| `tasks-sanity` | brand | `sanity.query/getDocument/createDocument/patchDocument/mutate/uploadAsset` | @sanity/client | ✅ | CMS publish → enrich → write back (cms-content-enrich) |
| `tasks-contentful` | brand | `contentful.getEntries/getEntry/createEntry/updateEntry/publishEntry/createAsset/getContentTypes` | CDA + CMA REST | ✅ | enterprise CMS content ops with publish lifecycle |
| `tasks-strapi` | brand | `strapi.find/findOne/create/update/delete/upload` | Strapi 5 REST | ✅ | self-hosted / open-source CMS content ops |
| `tasks-linear` | brand | `linear.createIssue/moveIssue/commentOnIssue/listCycleIssues/linkPR` | Linear SDK | ✅ | error/issue → classify → Linear issue → Slack |
| `tasks-sentry` | brand | `sentry.getIssue/resolveIssue/assignIssue/listNewErrors` | Sentry API | ✅ | crash → Linear issue → Slack |
| `tasks-pagerduty` | brand | `pagerduty.trigger/acknowledge/resolve/addNote` | Events API | ✅ | incident auto-response |
| `tasks-discord` | brand | `discord.postMessage/createThread/awaitButton` | Discord API | ✅ | community bots w/ durable interaction gates |
| `tasks-jira` | brand | `jira.createIssue/transition/comment/jql` | Jira REST | ✅ | enterprise triage |
| `tasks-gitlab` | brand | `gitlab.listMRs/mergeWhenGreen/createIssue` | GitLab API | ✅ | non-GitHub shops |
| `tasks-figma` | brand | `figma.getFile/exportFrame/listComments` | Figma API | ✅ | design-handoff automation |

## 2. Agent & AI primitives — the moat

Where Workflows beats a Lambda-and-glue setup: durable, resumable, observable agent steps.
Each of these leans on per-task durable retry + dashboard lineage — impossible with a plain helper.

> **Vendor packs, not drivers** ([ADR-0013](docs/adr/0013-vendor-first-package-shape.md)).
> The modern agent-tool list (Firecrawl, Browserbase, Exa, Tavily, ElevenLabs, Deepgram, E2B,
> Fal, Replicate, LlamaIndex, Pinecone, …) is long — and these are things you **choose** for
> their differentiated features, not commodities you swap. So each is **its own vendor pack**
> (`tasks-firecrawl`, `tasks-exa`, `tasks-elevenlabs`, …), full-fidelity to its API and
> partnership-ready. Only genuine commodities stay capability packs: the orchestration
> primitives (`tasks-agent`, `tasks-eval`, `tasks-mcp`, native `tasks-rag`) and `tasks-embed`
> / `tasks-scrape` (plain fetch).

**Orchestration & commodity capabilities**

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-agent` | cap | `agent.plan/step/reflect/loop` (+`runTool/route/memory`) | uses `tasks-llm` | ✅ | **Durable ReAct loop** — survives a crash mid-loop, resumes from checkpoint. Agent memory folds in here (over `tasks-render-kv` / a vector pack), not a separate pack. |
| `tasks-rag` | cap | `rag.chunk/embed/index/retrieve/answer` | `tasks-embed` + a vector pack + `tasks-llm` | P2 | Native retrieval orchestration; fan-out embedding as parallel durable runs. Frameworks (LlamaIndex) are their own vendor packs. |
| `tasks-embed` | cap | `embed.text/image` | OpenAI, Cohere, Voyage | P2 | Commodity embeddings behind one surface; input side of `tasks-rag`. `llm.embed` covers text today. |
| `tasks-eval` | cap | `eval.runSuite/gradePair/regressionGate` | `tasks-llm` | P2 | CI for prompts/agents; fan-out grading with lineage per case. Shipped instead as the vendor packs `tasks-braintrust` and `tasks-langsmith` (ADR-0013). |
| `tasks-mcp` | cap | `mcp.callTool/listTools/bridge` | any MCP server | P2 | Protocol bridge (not a vendor) — turn any MCP server into durable tasks. |
| `tasks-scrape` | cap | `scrape.fetch/extract` (+`toMarkdown/crawl`) | plain fetch | ✅ (fetch/extract) | Commodity fetching, per-URL retry, parallel fan-out. Firecrawl is its own pack below. |

**Vendor packs — retrieval, browsing, execution, vectors**

| Package | Kind | Namespace · tasks | Vendor | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-firecrawl` | brand | `firecrawl.scrape/crawl/map/extract` | Firecrawl | ✅ | Managed crawl + schema extraction — chosen for its extract object model. |
| `tasks-exa` | brand | `exa.search/findSimilar/getContents/answer` | Exa | ✅ | Neural web search for agents — the retrieval front door. |
| `tasks-tavily` | brand | `tavily.search/extract` | Tavily | P2 | Search + extract tuned for LLMs. |
| `tasks-browserbase` | brand | `browserbase.createSession/act/extract/screenshot` | Browserbase | ✅ | Managed headless browser; each action a checkpointed step. |
| `tasks-e2b` | brand | `e2b.runCode/runCommand/writeFiles/uploadFile` | E2B | ✅ | Isolated code/command sandbox — the agent's hands. |
| `tasks-pinecone` | brand | `pinecone.upsert/query/delete/createIndex` | Pinecone | ✅ | Managed vectors. (pgvector-backed vectors: via `tasks-render-postgres`.) |
| `tasks-qdrant` | brand | `qdrant.upsert/query/delete/createCollection` | Qdrant | P2 | OSS/self-host vectors. |
| `tasks-llamaindex` | brand | `llamaindex.buildIndex/query/retrieve` | LlamaIndex | P2 | RAG framework as a pack; alternative to native `tasks-rag`. |

### Multimodal generation

Generate/understand image, audio, and video. These are **vendor packs** — you pick a model
provider for its quality, not to swap it. (Image/audio *understanding* — "describe this
screenshot" — is just multimodal LLM input → `tasks-llm`, not a separate pack.)

| Package | Kind | Namespace · tasks | Vendor | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-elevenlabs` | brand | `elevenlabs.tts/stt/cloneVoice/dub/soundEffect` | ElevenLabs | ✅ | Flagship voice; partnership-ready. Supersedes the §3 stub. |
| `tasks-deepgram` | brand | `deepgram.transcribe/diarize/detectLanguage/summarize` | Deepgram | P2 | STT + audio analysis. |
| `tasks-fal` | brand | `fal.run/generateImage/upscale` | Fal | **P1** | Fast image/model hosting. |
| `tasks-replicate` | brand | `replicate.run/predict/getPrediction` | Replicate | ✅ | Run any hosted model by id. |
| `tasks-stability` | brand | `stability.generate/upscale/edit` | Stability AI | P2 | Image generation & editing. |
| `tasks-textract` | brand | `textract.analyzeDocument/detectText` | AWS Textract | P2 | OCR / structured document extraction. Supersedes the §8 vision stub. |

## 3. Communications

Reliable delivery that never drops on a downstream blip; `await*` tasks = durable human loops.

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-resend` | brand | `resend.send/template/awaitReply` (+`sendBatch/broadcast/audiences`) | Resend | ✅ | Email is vendor-first (ADR-0016); renamed from `tasks-email`. `awaitReply` gates a run on a human replying. Other email vendors: `tasks-sendgrid`, `tasks-postmark`. |
| `tasks-twilio` | brand | `sms.send/awaitReply` (+ messaging services, verify) | Twilio | ✅ | SMS is vendor-first (ADR-0016). Others: `tasks-vonage`, `tasks-messagebird`. |
| `tasks-fcm` | brand | `push.send/subscribe` (+ topics/devices) | Firebase Cloud Messaging | P3 | Push is vendor-first (ADR-0016). Others: `tasks-onesignal`, `tasks-expo`, `tasks-apns`. |
| voice (STT/TTS) | brand | → vendor packs in [§2 Multimodal generation](#multimodal-generation) | ElevenLabs, Deepgram | P1–P2 | `tasks-elevenlabs` / `tasks-deepgram`; real-time call agents would be `tasks-vapi`. |

## 4. Payments, billing & finance

Highest "we'd pay for this" energy — dunning is the canonical durable-retry story.

| Package | Kind | Namespace · tasks | Providers | Priority | Demo |
| --- | --- | --- | --- | --- | --- |
| `tasks-stripe` | brand | `stripe.getFailedInvoice/retryCharge/dunningStep/refund` | Stripe | ✅ | Failed payment → retry w/ backoff → Slack alert (proposal's worked example). |
| `tasks-paddle` | brand | `paddle.listSubscriptions/pauseSub/refund` | Paddle | P3 | SaaS billing outside Stripe. |
| `tasks-lemonsqueezy` | brand | `ls.listOrders/issueLicense/refund` | Lemon Squeezy | P3 | Indie SaaS. |
| `tasks-quickbooks` | brand | `qbo.createInvoice/sendInvoice/getPnL` | QuickBooks | P3 | Bookkeeping automation. |

## 5. Data & infrastructure plumbing

Unglamorous, high-leverage. `tasks-http` is the universal escape hatch — cheap to build, used everywhere.

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-http` | cap | `http.request/poll/webhookVerify` | fetch | ✅ | Any REST API as a durable task; `poll` = durable wait-until. |
| `tasks-render-postgres` | first-party | `postgres.query/execute/upsert/transaction/migrate/snapshotToStorage` | `pg` (Render Postgres, private net) | ✅ | First-party data-plane pack; supersedes the generic `tasks-postgres` (ADR-0015). |
| `tasks-storage` | cap | `blob.put/get/presign/list` | S3, R2, GCS | P2 | Provider-agnostic blob (no first-party Render object store to name). |
| `tasks-render-kv` | first-party | `kv.get/set/incr/expire/lock` | `ioredis` (Render Key Value, private net) | ✅ | First-party data-plane pack; supersedes the generic `tasks-keyvalue` (ADR-0015). Distributed locks + workflow state. |
| `tasks-render` | first-party | `render.triggerDeploy/awaitDeploy/scaleService/provision*` | Render API | ✅ | Control-plane — durable orchestration verbs (deploy/provision/scale), not an API mirror (ADR-0015). |
| `tasks-queue` | cap | `queue.enqueue/fanOut/awaitAll` | KV / SQS | P2 | Fan-out / fan-in as a package. |
| `tasks-etl` | cap | `etl.extract/transform/load/dedupe` | — | P3 | Data-pipeline steps. |
| `tasks-search` | cap | `search.index/query/suggest` | Typesense, Meilisearch, Elastic | P3 | Full-text indexing. |

## 6. Analytics, CRM & sales

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-analytics` | cap | `analytics.capture/identify/group` | PostHog, Segment, Amplitude | P2 | Event forwarding that never drops. Shipped instead as the vendor pack `tasks-posthog` (ADR-0013). |
| `tasks-hubspot` | brand | `hubspot.upsertContact/logActivity/createDeal` | HubSpot | ✅ | Lifecycle automation. |
| `tasks-salesforce` | brand | `sfdc.query/upsert/createTask` | Salesforce | ✅ | Enterprise CRM. |
| `tasks-clay` | brand | `clay.enrichContact/enrichCompany` | Clay | P3 | Enrichment pipelines. |
| `tasks-intercom` | brand | `intercom.createTicket/reply/tagUser` | Intercom | ✅ | Support automation. |

## 7. Cloud & DevOps (workflows that operate infra)

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-render` | first-party | → [§5](#5-data--infrastructure-plumbing) | Render API | ✅ | Dogfood: workflows that operate Render itself. Shipped as the first-party control-plane pack (ADR-0015), not a second brand pack. |
| `tasks-docker` | cap | `docker.build/push/run` | Docker/registry | P3 | CI-style build steps. |
| `tasks-vercel` | brand | `vercel.deploy/getDeployment/promote` | Vercel API | P3 | Deploy orchestration. |
| `tasks-cloudflare` | brand | `cf.purgeCache/dnsUpsert/deployWorker` | Cloudflare API | ✅ | Edge ops. |

## 8. Productivity, media & the exotic shelf

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-gcal` | brand | `gcal.createEvent/suggestTime/respond` | Google Calendar | ✅ | Scheduling assistants. |
| `tasks-gmail` | brand | `gmail.search/draft/label/send` | Gmail API | ✅ | Inbox automation. |
| `tasks-gdrive` | brand | `gdrive.upload/search/export` | Google Drive | ✅ | Doc pipelines. |
| vision | brand/cap | → [§2](#multimodal-generation) | Textract, `tasks-llm` | P2 | OCR/doc-extraction = `tasks-textract`; "describe this image" = multimodal `tasks-llm`, not a pack. |
| `tasks-pdf` | cap | `pdf.extract/render/merge/split` | pdf-lib / poppler | P3 | Document processing. |
| `tasks-social` | cap | `social.post/schedule` | X, LinkedIn | P3 | Draft-and-post workflows. |
| `tasks-shopify` | brand | `shopify.getOrder/fulfill/updateInventory` | Shopify | ✅ | Commerce ops. |
| `tasks-git` | cap | `git.clone/diff/commitPR` | git CLI | P3 | Agentic coding substrate: clone → LLM edits → open PR. |
| `tasks-onchain` | cap | `onchain.sign/verify/watch` | viem / ethers | P3 | Durable on-chain event reactions. |

## Shipped outside the original backlog

These packs were not in the first pass of this catalog. Each is a vendor pack under the
same rule, and each exists because an example needed it.

| Package | Namespace | Why it shipped |
| --- | --- | --- |
| `tasks-braintrust` | `braintrust.*` | Eval datasets, experiments, and a release gate (rag-release-gate). |
| `tasks-langsmith` | `langsmith.*` | The second eval platform behind the same gate. |
| `tasks-posthog` | `posthog.*` | Product-analytics signals for a guarded release. |
| `tasks-datadog` | `datadog.*` | Monitors, incidents, and downtime for the same guard. |
| `tasks-launchdarkly` | `launchdarkly.*` | The flag rollout that guard holds or advances. |
| `tasks-workos` | `workos.*` | Directory and audit events as release context. |
| `tasks-zendesk` | `zendesk.*` | Incremental ticket export for support-data-ops. |
| `tasks-snowflake` | `snowflake.*` | The warehouse side of the same reconciliation. |
| `tasks-cloudinary` | `cloudinary.*` | Media storage and transforms for ai-media-pipeline. |
| `tasks-sanity` · `tasks-contentful` · `tasks-strapi` | `sanity.*` · `contentful.*` · `strapi.*` | Three CMS object models, one per product. |

---

## Recommended build order

Sequenced by dev-love × demo-unlock × effort — not raw desirability. All five have since
shipped; the argument is kept because it is the sequencing heuristic, not the result.

1. **`tasks-notion`** ✅ *shipped* — the universal output sink. Composes with everything you
   already have, upgrades the current triage demo, and enables a *second* demo (deep-research)
   that reuses `tasks-llm` untouched — the proposal's stretch proof, "two demos from one package."
2. **`tasks-linear`** ✅ *shipped* — the tool devs live in; instant "I want this." Its best demo
   overlaps the github-triage shape, so it comes after Notion opens a genuinely new surface.
3. **`tasks-scrape`** ✅ *shipped* (`scrape.fetch`/`scrape.extract`) — the input side of
   deep-research. Composed with tasks-llm + tasks-notion in [`examples/deep-research`](examples/deep-research),
   the second demo that reuses tasks-llm untouched. (`tasks-http` next, same theme.)
4. **`tasks-stripe`** ✅ *shipped* — the canonical durable-retry story on one slide.
5. **`tasks-agent`** ✅ *shipped* (flagship) — the moat made concrete. Held until a sink exists so the
   "agent that survives a restart" demo has somewhere real to land. Highest wow, highest risk
   of sprawl — scope it tightly (loop control + tool-calling + state, nothing more).

## Notes on scope discipline

- **Start with 5–10 packages, not 50** (proposal hard-problem #4: maintenance rot). This
  was the discipline, and 47 packs later it is the open risk: every one of them needs CI
  against SDK releases, and most have never been run against the real vendor.
- **P3 is deliberately a wishlist.** Listing them proves the surface is huge; building them
  proves nothing until the contract and the first demos are rock-solid.
- **Community/`render/*` namespace split** and cross-service `invokeRemote` are separate
  decisions (see proposal) — this catalog assumes official, single-service packages.
