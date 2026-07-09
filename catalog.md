# Render Tasks — Package Catalog

The candidate task packages for the workflow stdlib. This is the idea backlog behind
[proposal.md](proposal.md): what to build, in what order, and *why each one earns its place*.

Lens for the whole catalog: **things developers would love** — the tools they live in
(Linear, Notion, GitHub) and the agent-focused primitives that make Render Workflows the
obvious place to run durable, composable automation.

> **Deepening existing packs:** this catalog is about *which packages* to build. For the
> per-package **task surface** — the shipped tasks plus curated high-value additions that
> make each thin pack genuinely useful — see
> [`docs/task-surface-roadmap.md`](docs/task-surface-roadmap.md).

## The one rule that decides a package's shape

> **Would a workflow author ever want to swap the provider without rewriting their logic?**
> - **Yes** → **capability** package (`sms.send`, `llm.classify`, `blob.put`). Provider is an env/config choice; multiple drivers live inside one package behind one surface.
> - **No — the whole point is this product's object model** → **brand** package (`notion.upsertPage`, `linear.moveIssue`, `stripe.dunningStep`).

Corollary: only build a *capability* abstraction when you have **≥2 real drivers** and the
interface is honestly shared. A `tasks-sms` with a Twilio driver only is just `tasks-twilio`
in a costume — ship the brand pack and promote it later. `tasks-llm` is the reference
capability package (Anthropic ↔ OpenAI, zero workflow changes); `tasks-github` / `tasks-slack`
are the reference brand packages.

## What a package must ship (the contract)

Every package follows the same rules (full detail in the [README](README.md#the-package-contract)):

- `@renderinc/sdk` is a **pinned peer dependency** (single shared `TaskRegistry`); vendor SDKs are regular deps, encapsulated inside task functions.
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
| `tasks-linear` | brand | `linear.createIssue/moveIssue/commentOnIssue/listCycleIssues/linkPR` | Linear SDK | **P1** | error/issue → classify → Linear issue → Slack |
| `tasks-sentry` | brand | `sentry.getIssue/resolveIssue/assignIssue/listNewErrors` | Sentry API | P2 | crash → Linear issue → Slack |
| `tasks-pagerduty` | brand | `pagerduty.trigger/acknowledge/resolve/addNote` | Events API | P2 | incident auto-response |
| `tasks-discord` | brand | `discord.postMessage/createThread/awaitButton` | Discord API | P2 | community bots w/ durable interaction gates |
| `tasks-jira` | brand | `jira.createIssue/transition/comment/jql` | Jira REST | P2 | enterprise triage |
| `tasks-gitlab` | brand | `gitlab.listMRs/mergeWhenGreen/createIssue` | GitLab API | P3 | non-GitHub shops |
| `tasks-figma` | brand | `figma.getFile/exportFrame/listComments` | Figma API | P3 | design-handoff automation |

## 2. Agent & AI primitives — the moat

Where Workflows beats a Lambda-and-glue setup: durable, resumable, observable agent steps.
Each of these leans on per-task durable retry + dashboard lineage — impossible with a plain helper.

> **Drivers, not packs.** The modern agent-tool list (Firecrawl, Browserbase, Exa, Tavily,
> ElevenLabs, Deepgram, E2B, Fal, Replicate, LlamaIndex, …) is long — but per
> [the shape rule](#the-one-rule-that-decides-a-packages-shape) almost none of them is its
> own package. They are **drivers** inside a capability pack whose surface you'd keep while
> swapping the vendor:
> Firecrawl → `tasks-scrape` · Browserbase → `tasks-browser` · Exa/Tavily → `tasks-search` ·
> ElevenLabs/Deepgram → `tasks-voice` · Fal/Replicate → `tasks-image` ·
> LlamaIndex/LangChain → `tasks-rag` · E2B/Modal → `tasks-sandbox`.
> A vendor earns its own brand pack only when its object model is the point and there's no real
> substitute — none of the above qualify today, so we add **capabilities**, not vendor packs.

| Package | Kind | Namespace · tasks | Drivers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-agent` | cap | `agent.plan/step/reflect/loop` (+`runTool/route/memory`) | uses `tasks-llm` | ✅ | **Durable ReAct loop** — survives a crash mid-loop, resumes from checkpoint. Agent memory folds in here (over `tasks-keyvalue`/`tasks-vectordb`) rather than a separate pack. |
| `tasks-search` | cap | `search.web/news/answer` | Exa, Tavily, Serper, Brave | **P1** | Web search for agents — the retrieval front door. Provider-agnostic like `tasks-llm`. |
| `tasks-rag` | cap | `rag.chunk/embed/index/retrieve/answer` | LlamaIndex, LangChain, native (+`tasks-embed`/`tasks-vectordb`) | P2 | Fan-out embedding across thousands of chunks as parallel durable runs. LlamaIndex is a driver, not a pack. |
| `tasks-vectordb` | cap | `vector.upsert/query/delete/createIndex` | Pinecone, Qdrant, pgvector, Weaviate | P2 | Provider-agnostic vector store. |
| `tasks-embed` | cap | `embed.text/image` | OpenAI, Cohere, Voyage | P2 | Embeddings behind one surface; the input side of `tasks-rag`. |
| `tasks-scrape` | cap | `scrape.fetch/extract` (+`toMarkdown/crawl`) | fetch, Firecrawl | ✅ (fetch/extract) | Durable fetching, per-URL retry, parallel fan-out. Firecrawl = driver. |
| `tasks-browser` | cap | `browser.navigate/act/extract/screenshot` | Playwright, Browserbase, Steel | P2 | Agentic browsing; each action a checkpointed step. Browserbase = driver. |
| `tasks-sandbox` | cap | `sandbox.runCode/runCommand/writeFiles` | E2B, Modal, Daytona | P2 | Durable, isolated code/command execution — the agent's hands. |
| `tasks-mcp` | cap | `mcp.callTool/listTools/bridge` | any MCP server | P2 | Turn any MCP server into durable tasks — instant huge surface. |
| `tasks-eval` | cap | `eval.runSuite/gradePair/regressionGate` | `tasks-llm` | P2 | CI for prompts/agents; fan-out grading with lineage per case. |

### Multimodal generation

Generation and understanding across image, audio, and vision — each a capability with swappable
model providers, the same shape as `tasks-llm`.

| Package | Kind | Namespace · tasks | Drivers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-image` | cap | `image.generate/edit/variation/upscale/removeBackground` | OpenAI, Stability, Fal, Replicate, Ideogram | **P1** | Text→image + edits; durable per-image runs, parallel fan-out. Fal/Replicate are model-hosting drivers. |
| `tasks-voice` | cap | `voice.transcribe/synthesize/cloneVoice/call` | ElevenLabs, Deepgram, OpenAI, Cartesia, Vapi | P2 | STT + TTS + voice cloning + durable call agents. (Supersedes the §3 stub.) |
| `tasks-vision` | cap | `vision.ocr/describe/detect/extractDocument` | Anthropic, OpenAI, Textract, Google Vision | P2 | Invoice/receipt/document pipelines; image understanding for agents. (Supersedes the §8 stub.) |

## 3. Communications

Reliable delivery that never drops on a downstream blip; `await*` tasks = durable human loops.

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-email` | cap | `email.send/template/awaitReply` | Resend, SendGrid, SES, Postmark | **P1** | `awaitReply` gates a run on a human replying. |
| `tasks-sms` | cap | `sms.send/awaitReply` | Twilio, Vonage, MessageBird | P2 | 2FA / notifications with retry. |
| `tasks-push` | cap | `push.send/subscribe` | FCM, APNs, Expo, Web Push | P3 | Mobile/web notifications. |
| `tasks-voice` | cap | → see [§2 Multimodal generation](#multimodal-generation) | ElevenLabs, Deepgram, Vapi | P2 | Full voice surface (transcribe/synthesize/clone/call) is specced in §2. |

## 4. Payments, billing & finance

Highest "we'd pay for this" energy — dunning is the canonical durable-retry story.

| Package | Kind | Namespace · tasks | Providers | Priority | Demo |
| --- | --- | --- | --- | --- | --- |
| `tasks-stripe` | brand | `stripe.getFailedInvoice/retryCharge/dunningStep/refund` | Stripe | **P1** | Failed payment → retry w/ backoff → Slack alert (proposal's worked example). |
| `tasks-paddle` | brand | `paddle.listSubscriptions/pauseSub/refund` | Paddle | P3 | SaaS billing outside Stripe. |
| `tasks-lemonsqueezy` | brand | `ls.listOrders/issueLicense/refund` | Lemon Squeezy | P3 | Indie SaaS. |
| `tasks-quickbooks` | brand | `qbo.createInvoice/sendInvoice/getPnL` | QuickBooks | P3 | Bookkeeping automation. |

## 5. Data & infrastructure plumbing

Unglamorous, high-leverage. `tasks-http` is the universal escape hatch — cheap to build, used everywhere.

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-http` | cap | `http.request/poll/webhookVerify` | fetch | **P1** | Any REST API as a durable task; `poll` = durable wait-until. |
| `tasks-postgres` | brand-ish | `pg.query/upsert/migrate/snapshotToBlob` | node-postgres | P2 | Render Postgres first-class. |
| `tasks-storage` | cap | `blob.put/get/presign/list` | S3, R2, GCS | P2 | Provider-agnostic blob. |
| `tasks-keyvalue` | cap | `kv.get/set/incr/lock` | Redis/Valkey (Render KV) | P2 | Distributed locks + state for workflows. |
| `tasks-queue` | cap | `queue.enqueue/fanOut/awaitAll` | KV / SQS | P2 | Fan-out / fan-in as a package. |
| `tasks-etl` | cap | `etl.extract/transform/load/dedupe` | — | P3 | Data-pipeline steps. |
| `tasks-search` | cap | `search.index/query/suggest` | Typesense, Meilisearch, Elastic | P3 | Full-text indexing. |

## 6. Analytics, CRM & sales

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-analytics` | cap | `analytics.capture/identify/group` | PostHog, Segment, Amplitude | P2 | Event forwarding that never drops. |
| `tasks-hubspot` | brand | `hubspot.upsertContact/logActivity/createDeal` | HubSpot | P3 | Lifecycle automation. |
| `tasks-salesforce` | brand | `sfdc.query/upsert/createTask` | Salesforce | P3 | Enterprise CRM. |
| `tasks-clay` | brand | `clay.enrichContact/enrichCompany` | Clay | P3 | Enrichment pipelines. |
| `tasks-intercom` | brand | `intercom.createTicket/reply/tagUser` | Intercom | P3 | Support automation. |

## 7. Cloud & DevOps (workflows that operate infra)

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-render` | brand | `render.triggerDeploy/tailLogs/rollback/scale` | Render API | P2 | Dogfood: workflows that operate Render itself. |
| `tasks-docker` | cap | `docker.build/push/run` | Docker/registry | P3 | CI-style build steps. |
| `tasks-vercel` | brand | `vercel.deploy/getDeployment/promote` | Vercel API | P3 | Deploy orchestration. |
| `tasks-cloudflare` | brand | `cf.purgeCache/dnsUpsert/deployWorker` | Cloudflare API | P3 | Edge ops. |

## 8. Productivity, media & the exotic shelf

| Package | Kind | Namespace · tasks | Providers | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| `tasks-gcal` | brand | `gcal.createEvent/suggestTime/respond` | Google Calendar | P3 | Scheduling assistants. |
| `tasks-gmail` | brand | `gmail.search/draft/label/send` | Gmail API | P3 | Inbox automation. |
| `tasks-gdrive` | brand | `gdrive.upload/search/export` | Google Drive | P3 | Doc pipelines. |
| `tasks-vision` | cap | → see [§2 Multimodal generation](#multimodal-generation) | Anthropic, OpenAI, Textract | P2 | OCR/describe/detect/extractDocument is specced in §2. |
| `tasks-pdf` | cap | `pdf.extract/render/merge/split` | pdf-lib / poppler | P3 | Document processing. |
| `tasks-social` | cap | `social.post/schedule` | X, LinkedIn | P3 | Draft-and-post workflows. |
| `tasks-shopify` | brand | `shopify.getOrder/fulfill/updateInventory` | Shopify | P3 | Commerce ops. |
| `tasks-git` | cap | `git.clone/diff/commitPR` | git CLI | P3 | Agentic coding substrate: clone → LLM edits → open PR. |
| `tasks-onchain` | cap | `onchain.sign/verify/watch` | viem / ethers | P3 | Durable on-chain event reactions. |

---

## Recommended build order

Sequenced by dev-love × demo-unlock × effort — not raw desirability.

1. **`tasks-notion`** ✅ *shipped* — the universal output sink. Composes with everything you
   already have, upgrades the current triage demo, and enables a *second* demo (deep-research)
   that reuses `tasks-llm` untouched — the proposal's stretch proof, "two demos from one package."
2. **`tasks-linear`** (P1) — the tool devs live in; instant "I want this." Its best demo
   overlaps the github-triage shape, so it comes after Notion opens a genuinely new surface.
3. **`tasks-scrape`** ✅ *shipped* (`scrape.fetch`/`scrape.extract`) — the input side of
   deep-research. Composed with tasks-llm + tasks-notion in [`examples/deep-research`](examples/deep-research),
   the second demo that reuses tasks-llm untouched. (`tasks-http` next, same theme.)
4. **`tasks-stripe`** (P1) — the canonical durable-retry story on one slide.
5. **`tasks-agent`** (P2, flagship) — the moat made concrete. Held until a sink exists so the
   "agent that survives a restart" demo has somewhere real to land. Highest wow, highest risk
   of sprawl — scope it tightly (loop control + tool-calling + state, nothing more).

## Notes on scope discipline

- **Start with 5–10 packages, not 50** (proposal hard-problem #4: maintenance rot). This
  catalog is the backlog, not the sprint. Every package needs CI against SDK releases.
- **P3 is deliberately a wishlist.** Listing them proves the surface is huge; building them
  proves nothing until the contract and the first demos are rock-solid.
- **Community/`render/*` namespace split** and cross-service `invokeRemote` are separate
  decisions (see proposal) — this catalog assumes official, single-service packages.
