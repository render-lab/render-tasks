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

## Recording verification

Record successful checks in **[verification.json](../verification.json)** under `checks`. Use the exact registered
task names, the UTC date the evidence was recorded (`YYYY-MM-DD`), and a short
public description of the scenario and observed result. Keep run references and
test conditions in this tracker. Never include request bodies or credentials.

- `live` means the operation succeeded against the real service.
- `hosted-live` also confirms execution on a deployed Render workflow.
- `hosted-fixture` documents orchestration with simulated responses. It adds
  no live coverage. Record only task calls, excluding inline flow steps.

Group tasks only when the same evidence covers all of them. A console fallback,
empty write, failed run, or package installation cannot establish live coverage.
Counts include each task once per language. Dates describe historical evidence,
without certifying later releases. Remove obsolete names when a task retires
and keep the historical narrative here.


The original issue triage and deep research entries use the dates of the
tracker commits `a1eaa94` and `526cfed`. The deployment environment was not
recorded. Keep these classified as `live` until a hosted check is documented.
The website validates names against the generated catalog at build time.
For the first ten packs see the [verification plan](verification-first-ten.md).

## Wave 9 on December 14, 2026

We ran 9 operations on Render Workflows from `fb30db1`.
Each runner called Exa directly. We compared the completed agent output and
the Webset item with separate API reads. The cancellation checks targeted
separate runs. We verified each monitor’s schedule and deleted it before it
could run. We removed all scratch resources, key copies and temporary workflows.

| Operation | Pack version | Connection | Successful task runs |
| --- | --- | --- | --- |
| `exa.startAgent` | 0.2.1 | Direct API | `trn-08t4gdcg0k4mensj000af8as0`, `trn-08t4gdcg0kd7gf9hg00as8oq0` |
| `exa.awaitAgent` | 0.2.1 | Direct API | `trn-08t4gdcg0k5mensj000af8at0` |
| `exa.cancelAgent` | 0.2.1 | Direct API | `trn-08t4gdcg0kdngf9hg00as8oqg` |
| `exa.createWebset` | 0.2.1 | Direct API | `trn-08t4gdcg0k4mensj000af8asg`, `trn-08t4gdcg0kd5fd7bs73aac18g` |
| `exa.awaitWebset` | 0.2.1 | Direct API | `trn-08t4gdcg0k64r2ptg00dn9scg` |
| `exa.listWebsetItems` | 0.2.1 | Direct API | `trn-08t4gdcg0kc6ensj000af8aug` |
| `exa.createWebsetMonitor` | 0.2.1 | Direct API | `trn-08t4gdcg0kjmensj000af8b10` |
| `exa.cancelWebset` | 0.2.1 | Direct API | `trn-08t4gdcg0ke6ensj000af8avg` |
| `exa.deleteWebset` | 0.2.1 | Direct API | `trn-08t4gdcg0kfeensj000af8b0g`, `trn-08t4gdcg0kn4r2ptg00dn9se0` |

## Slack release verification on December 14, 2026

The npm tarball for `@render-lab/tasks-slack@0.4.1` matched the
[publish job](https://github.com/render-lab/render-tasks/actions/runs/49318716171)
(SHA-1 `9a74ab4606554b58bbb8161055dbd0433e727915`). A clean installation
registered ten tasks with one copy of the SDK and passed the signed upload
fixture. The hosted checks below used the Wave 8 source revision.

## Wave 8 on December 14, 2026

We ran 17 operations on Render Workflows from `89d4460`.
We used the connected accounts through an authenticated relay. The runners
received only the test data and no account credentials. Gmail recipients were
restricted to the same mailbox. We checked scheduled Slack delivery and the
two uploaded files, then removed the test content and stopped the runners.

Slack results refer to the source revision above, which replaces the retired
upload endpoint. The connector supplied the permalink from the parent post.
These checks exclude direct bot authentication, Gmail OAuth setup and
a direct call to Slack's permalink endpoint. We excluded two TypeScript
channel-history runs because the relay paired text with the wrong timestamp.
The listed rerun matched the edited message and its timestamp.

| Operation | Pack version | Connection | Successful task runs |
| --- | --- | --- | --- |
| `slack.updateMessage` | 0.4.0 | Connector | `trn-08t4gdcfvt6sr2ptg00dn9s10` |
| `slack.listChannelHistory` | 0.4.0 | Connector | `trn-08t4gdcfvulk8raq000dpv230` |
| `slack.awaitReply` | 0.4.0 | Connector | `trn-08t4gdcfvtcvgf9hg00as8od0` |
| `slack.getPermalink` | 0.4.0 | Connector | `trn-08t4gdcfvt9ngf9hg00as8oc0` |
| `slack.scheduleMessage` | 0.4.0 | Connector | `trn-08t4gdcfvt2sr2ptg00dn9s00` |
| `slack.uploadFile` | 0.4.0 | Connector | `trn-08t4gdcfvumvgf9hg00as8of0` |
| `gmail.send` | 0.4.1 | Connector | `trn-08t4gdcfvt6ta58i000bsgmog` |
| `gmail.getMessage` | 0.4.1 | Connector | `trn-08t4gdcfvtbcr2ptg00dn9s1g` |
| `gmail.draft` | 0.4.1 | Connector | `trn-08t4gdcfvt4sr2ptg00dn9s0g` |
| `gmail.reply` | 0.4.1 | Connector | `trn-08t4gdcfvtflfd7bs73aac0m0` |
| `gmail.getThread` | 0.4.1 | Connector | `trn-08t4gdcfvtk5fd7bs73aac0n0` |
| `gmail.awaitReply` | 0.4.1 | Connector | `trn-08t4gdcfvtpc8raq000dpv21g` |
| `gmail.forward` | 0.4.1 | Connector | `trn-08t4gdcfvtrda58i000bsgmqg` |
| `gmail.createLabel` | 0.4.1 | Connector | `trn-08t4gdcfvt2ta58i000bsgmo0` |
| `gmail.label` | 0.4.1 | Connector | `trn-08t4gdcfvtdda58i000bsgmpg` |
| `gmail.archive` | 0.4.1 | Connector | `trn-08t4gdcfvu0mensj000af8akg` |
| `gmail.trash` | 0.4.1 | Connector | `trn-08t4gdcfvu348raq000dpv22g` |

## Wave 7 on December 14, 2026

We ran 20 operations on Render Workflows from `0e119f0`.
A temporary authenticated relay limited writes to disposable resources.
Credentials stayed outside the deployed workflows. The read checks also
covered two public repositories, the merged Wave 6 pull request and a live
playground deployment. Only the test resources received writes.

We dispatched a check on an isolated branch and confirmed its success on
the exact head before merging it. The relay pinned the merge to that commit.
Each runner used a private service and a Postgres database in the playground. We removed the test resources afterward.
These checks do not cover direct authentication or a failed merge check.

| Operation | Pack version | Connection | Successful task runs |
| --- | --- | --- | --- |
| `github.listOrganizationRepositories` | 0.8.1 | Relay | `trn-08t4gdcfva2dfd7bs73aac090` |
| `github.getBranch` | 0.8.1 | Relay | `trn-08t4gdcfva37gf9hg00as8nu0`, `trn-08t4gdcfvcbcr2ptg00dn9rn0` |
| `github.getPR` | 0.8.1 | Relay | `trn-08t4gdcfva3vgf9hg00as8nv0`, `trn-08t4gdcfvcc7gf9hg00as8o4g` |
| `github.ensureOrganizationRepository` | 0.8.1 | Relay | `trn-08t4gdcfvbrta58i000bsgmbg`, `trn-08t4gdcfvbungf9hg00as8o1g` |
| `github.updateRepository` | 0.8.1 | Relay | `trn-08t4gdcfvc4s8raq000dpv1l0` |
| `github.createIssue` | 0.8.1 | Relay | `trn-08t4gdcfvc5vgf9hg00as8o2g` |
| `github.commentOnIssue` | 0.8.1 | Relay | `trn-08t4gdcfvc7dfd7bs73aac09g` |
| `github.dispatchWorkflow` | 0.8.1 | Relay | `trn-08t4gdcfvcdk8raq000dpv1n0` |
| `github.mergeWhenGreen` | 0.8.1 | Relay | `trn-08t4gdcfvcis8raq000dpv1ng` |
| `github.deleteBranch` | 0.8.1 | Relay | `trn-08t4gdcfvcndfd7bs73aac0c0` |
| `github.deleteRepository` | 0.8.1 | Relay | `trn-08t4gdcfvd4c8raq000dpv1rg` |
| `render.createPrivateService` | 0.3.3 | Relay | `trn-08t4gdcfvbida58i000bsgmb0` |
| `render.ensureService` | 0.3.3 | Relay | `trn-08t4gdcfvc9fgf9hg00as8o3g` |
| `render.awaitInitialDeployId` | 0.3.3 | Relay | `trn-08t4gdcfvb6ta58i000bsgma0`, `trn-08t4gdcfvc7vgf9hg00as8o30` |
| `render.triggerDeploy` | 0.3.3 | Relay | `trn-08t4gdcfvcatfd7bs73aac0a0` |
| `render.awaitDeploy` | 0.3.3 | Relay | `trn-08t4gdcfvb7ta58i000bsgmag`, `trn-08t4gdcfvcc48raq000dpv1mg` |
| `render.scaleService` | 0.3.3 | Relay | `trn-08t4gdcfvci5fd7bs73aac0b0`, `trn-08t4gdcfvcitfd7bs73aac0bg` |
| `render.suspendService` | 0.3.3 | Relay | `trn-08t4gdcfvcjk8raq000dpv1og` |
| `render.resumeService` | 0.3.3 | Relay | `trn-08t4gdcfvcls8raq000dpv1p0` |
| `render.provisionPostgres` | 0.3.3 | Relay | `trn-08t4gdcfvbifgf9hg00as8o0g`, `trn-08t4gdcfvc76ensj000af8a8g` |

## Wave 6 on December 14, 2026

We ran 15 operations on Render Workflows from `b115687`.
A temporary sandbox served a GraphQL schema, a signed test payload and a
skill file. The webhook task checked the payload locally within its hosted run.
The model calls used OpenAI `gpt-4o-mini` with synthetic inputs.

The Notion connector created a private database and searched within a scratch
page. It confirmed the matching child page went to Trash. These checks do
not establish direct integration permissions or workspace-wide search.
An authenticated relay forwarded provisioning calls to Render. The Key Value
tasks used the new instance directly over the private network. We removed
the scratch data, credentials, instances, workflows and sandbox afterward.

| Operation | Pack version | Connection | Successful task runs |
| --- | --- | --- | --- |
| `http.graphql` | 0.2.2 | Direct | `trn-08t4gdcfugis8raq000dpv0m0`, `trn-08t4gdcfugjkr2ptg00dn9r90`, `trn-08t4gdcfugkc8raq000dpv0n0` |
| `http.webhookVerify` | 0.2.2 | Signed payload | `trn-08t4gdcfugldfd7bs73aabvn0`, `trn-08t4gdcfugm5a58i000bsglv0` |
| `llm.loadSkill` | 0.8.2 | Direct | `trn-08t4gdcfugis8raq000dpv0lg` |
| `llm.chat` | 0.8.2 | Direct | `trn-08t4gdcfugo5fd7bs73aabvng` |
| `llm.moderate` | 0.8.2 | Direct | `trn-08t4gdcfugos8raq000dpv0o0`, `trn-08t4gdcfugpk8raq000dpv0og` |
| `llm.rerank` | 0.8.2 | Direct | `trn-08t4gdcfugqc8raq000dpv0p0` |
| `llm.translate` | 0.8.2 | Direct | `trn-08t4gdcfugr5fd7bs73aabvq0` |
| `notion.createDatabase` | 0.7.1 | Connector | `trn-08t4gdcfugucr2ptg00dn9ra0` |
| `notion.search` | 0.7.1 | Connector | `trn-08t4gdcfuh6k8raq000dpv190` |
| `notion.archivePage` | 0.7.1 | Connector | `trn-08t4gdcfuh8tfd7bs73aabvt0` |
| `render.provisionKeyValue` | 0.3.3 | Relay | `trn-08t4gdcfugiuensj000af89u0`, `trn-08t4gdcfugok8raq000dpv0ng` |
| `kv.incr` | 0.3.1 | Direct | `trn-08t4gdcfuifc8raq000dpv19g`, `trn-08t4gdcfuifc8raq000dpv1a0`, `trn-08t4gdcfuigcr2ptg00dn9rc0` |
| `kv.listPush` | 0.3.1 | Direct | `trn-08t4gdcfuih7gf9hg00as8nkg` |
| `kv.listRange` | 0.3.1 | Direct | `trn-08t4gdcfuihta58i000bsgm1g`, `trn-08t4gdcfuiik8raq000dpv1ag`, `trn-08t4gdcfuil5fd7bs73aac000` |
| `kv.delete` | 0.3.1 | Direct | `trn-08t4gdcfuijc8raq000dpv1b0`, `trn-08t4gdcfuikda58i000bsgm20` |

## Production usage checks on December 14, 2026

Wave 5 ran 33 operations on Render Workflows. We selected 32 from completed
production runs and added `postgres.searchVectors` to check the stored rows
before and after deletion. The table lists the dedicated verification runs.

We ran the first 31 operations from `dd3c581`. We then ran `notion.appendBlock`
and `notion.pageToMarkdown` from `7b067fb`. The Markdown readback returned
one block matching the paragraph we appended to a private scratch page.
The relay mapped the connector’s text to a paragraph. Block IDs remain unverified.

OpenAI, Key Value and Postgres used direct connections. A temporary Render
sandbox relayed GitHub and Sanity requests with credentials held locally.
The Sanity checks used unpublished drafts and the raw query perspective.
The Notion and Gmail checks used authenticated connectors. They do not
establish direct OAuth, integration permissions or complete directory and
mailbox enumeration. We closed the temporary issues and draft pull requests,
removed the test branches and cleaned up the scratch data.

| Operation | Pack version | Transport | Successful task runs |
| --- | --- | --- | --- |
| `llm.openCostLedger` | 0.8.2 | Direct API | `trn-08t4gdcft2ota58i000bsgl2g` |
| `llm.extract` | 0.8.2 | Direct API | `trn-08t4gdcft2plfd7bs73aabv8g` |
| `llm.embed` | 0.8.2 | Direct API | `trn-08t4gdcft2qda58i000bsgl30` |
| `llm.costReport` | 0.8.2 | Direct API | `trn-08t4gdcft2rc8raq000dpuvv0`, `trn-08t4gdcft2s5a58i000bsgl50` |
| `postgres.setupVectorStore` | 0.4.2 | Direct SQL | `trn-08t4gdcft1pmensj000af899g`, `trn-08t4gdcft1qfgf9hg00as8n2g` |
| `postgres.upsertVectors` | 0.4.2 | Direct SQL | `trn-08t4gdcft1r5fd7bs73aabv5g` |
| `postgres.execute` | 0.4.2 | Direct SQL | `trn-08t4gdcft1ruensj000af89a0`, `trn-08t4gdcft20k8raq000dpuvu0` |
| `postgres.searchVectors` | 0.4.2 | Direct SQL | `trn-08t4gdcft1skr2ptg00dn9qig`, `trn-08t4gdcft1tk8raq000dpuvtg`, `trn-08t4gdcft1vsr2ptg00dn9qjg` |
| `postgres.deleteVectors` | 0.4.2 | Direct SQL | `trn-08t4gdcft1ucr2ptg00dn9qj0`, `trn-08t4gdcft1v5fd7bs73aabv60` |
| `github.getRepository` | 0.8.1 | Relay | `trn-08t4gdcft43cr2ptg00dn9ql0` |
| `github.searchRepositories` | 0.8.1 | Relay | `trn-08t4gdcft44ta58i000bsgl90` |
| `github.searchCode` | 0.8.1 | Relay | `trn-08t4gdcft45kr2ptg00dn9qm0` |
| `github.createBranch` | 0.8.1 | Relay | `trn-08t4gdcft2qta58i000bsgl3g` |
| `github.commitFile` | 0.8.1 | Relay | `trn-08t4gdcft2tda58i000bsgl5g` |
| `github.commitFiles` | 0.8.1 | Relay | `trn-08t4gdcft307gf9hg00as8n40` |
| `github.getFileContents` | 0.8.1 | Relay | `trn-08t4gdcft36mensj000af89cg` |
| `github.listTree` | 0.8.1 | Relay | `trn-08t4gdcft37fgf9hg00as8n50` |
| `github.openPR` | 0.8.1 | Relay | `trn-08t4gdcft40uensj000af89dg` |
| `github.listPRs` | 0.8.1 | Relay | `trn-08t4gdcft42cr2ptg00dn9qkg` |
| `github.reviewPR` | 0.8.1 | Relay | `trn-08t4gdcft436ensj000af89e0` |
| `github.updateIssue` | 0.8.1 | Relay | `trn-08t4gdcft325a58i000bsgl80` |
| `notion.listUsers` | 0.7.1 | Connector | `trn-08t4gdcft4hc8raq000dpv00g` |
| `notion.queryDatabase` | 0.7.1 | Connector | `trn-08t4gdcft4isr2ptg00dn9qng` |
| `notion.updateProperties` | 0.7.1 | Connector | `trn-08t4gdcft4ks8raq000dpv010` |
| `notion.queryDataSource` | 0.7.1 | Connector | `trn-08t4gdcft4ncr2ptg00dn9qo0` |
| `notion.createComment` | 0.7.1 | Connector | `trn-08t4gdcft54cr2ptg00dn9qqg` |
| `notion.listComments` | 0.7.1 | Connector | `trn-08t4gdcft56eensj000af89gg` |
| `notion.appendBlock` | 0.7.1 | Connector | `trn-08t4gdcftkjs8raq000dpv060` |
| `notion.pageToMarkdown` | 0.7.1 | Connector | `trn-08t4gdcftkmla58i000bsglg0` |
| `gmail.listLabels` | 0.4.1 | Connector | `trn-08t4gdcft4hda58i000bsgl9g` |
| `sanity.createDocument` | 0.2.1 | Relay | `trn-08t4gdcft506ensj000af89g0` |
| `sanity.getDocument` | 0.2.1 | Relay | `trn-08t4gdcft51da58i000bsglag` |
| `sanity.query` | 0.2.1 | Relay | `trn-08t4gdcft52tfd7bs73aabvbg` |

## Hosted checks on December 14, 2026

20 operations passed on Render Workflows from `5fb4471`. This brings
the first ten packs to 41 of 132 operations with hosted evidence per language.
The other 91 have no live record. The table covers the reruns and new checks.

The LLM task called OpenAI directly. A temporary authenticated relay
forwarded the GitHub and Render calls with credentials held locally. Slack,
Gmail and Notion used authenticated connectors through the relay. The
Notion connector exposed paragraph text and count. Gmail used a single
self-addressed draft. No email was sent. We removed test data afterward.

| Operation | Transport | Successful task runs |
| --- | --- | --- |
| `llm.complete` | Direct API | `trn-08t4gdcfslkla58i000bsgkm0` |
| `github.applyLabels` | Authenticated relay | `trn-08t4gdcfslskr2ptg00dn9qb0` |
| `render.createProject` | Authenticated relay | `trn-08t4gdcfslsfgf9hg00as8mrg`, `trn-08t4gdcfsm2sr2ptg00dn9qc0` |
| `render.provisionService` | Authenticated relay | `trn-08t4gdcfsm3k8raq000dpuvhg` |
| `render.getService` | Authenticated relay | `trn-08t4gdcfsmitfd7bs73aabut0` |
| `render.getDeployDiagnostics` | Authenticated relay | `trn-08t4gdcfsmjmensj000af893g` |
| `render.deleteResource` | Authenticated relay | `trn-08t4gdcfsmos8raq000dpuvk0`, `trn-08t4gdcfsmpngf9hg00as8mtg` |
| `render.deleteProject` | Authenticated relay | `trn-08t4gdcfsmqda58i000bsgkp0`, `trn-08t4gdcfsmr5a58i000bsgkq0` |
| `notion.upsertByProperty` | Connector | `trn-08t4gdcfsm1cr2ptg00dn9qbg`, `trn-08t4gdcfsmjvgf9hg00as8ms0` |
| `notion.upsertPage` | Connector | `trn-08t4gdcfsmofgf9hg00as8msg` |
| `notion.getPage` | Connector | `trn-08t4gdcfsncdfd7bs73aabuv0` |
| `notion.listBlocks` | Connector | `trn-08t4gdcfsnhlfd7bs73aabv00` |
| `gmail.search` | Connector | `trn-08t4gdcfsm1c8raq000dpuvgg` |
| `gmail.getFullThread` | Connector | `trn-08t4gdcfsmkc8raq000dpuvj0` |
| `gmail.labelThread` | Connector | `trn-08t4gdcfsmongf9hg00as8mt0`, `trn-08t4gdcfsmt48raq000dpuvkg` |
| `gmail.draftReply` | Connector | `trn-08t4gdcfsmv5fd7bs73aabuug` |
| `slack.openThread` | Connector | `trn-08t4gdcfsmomensj000af8940` |
| `slack.postMessage` | Connector | `trn-08t4gdcfsnetfd7bs73aabuvg` |
| `slack.addReaction` | Connector | `trn-08t4gdcfsmrtfd7bs73aabuu0` |
| `slack.awaitReaction` | Connector | `trn-08t4gdcfsn0da58i000bsgkqg` |

## Research and inbox checks on December 14, 2026

Ten operations passed from source at `6138b47`. Exa ran on Render.
Gmail and Notion ran on the local Render CLI. We forwarded the packs' HTTP
requests through authenticated connectors and checked the results in each
service. These tests cover the selected operations with connector translation.
Direct OAuth, Notion integration permissions and hosted connector delivery
remain untested.

- Exa 0.2.1 ran on Render. A bounded search found the Render Workflows docs, content retrieval returned 1,400 characters and the answer included eight citations, including Render.
- Notion 0.7.1 used a local connector transport on a private database. Two upserts matched one page. Reading it confirmed the update and one copy of the paragraph. Block IDs and token authentication were outside this check.
- Gmail 0.4.1 used a local connector transport to find a self-addressed draft and read its thread. The body contained the expected test text.
- Gmail 0.4.1 used a local connector transport to add and remove a star on a single-message thread and save an unsent reply in that thread. No email was sent.

The Notion transport used a title match and a single paragraph. The connector
returns Markdown, so the block check covers text and count only. We moved
the scratch database and parent page to Trash. Gmail used a draft as the seed.
We verified the star change by reading the label state after each write. We
confirmed that the reply was a draft on the same thread, moved the drafts to
Trash and found no matching sent mail.

| Task | Runner | Successful run IDs |
| --- | --- | --- |
| `exa.answer` | Render | `trn-08t4gdcfs18sr2ptg00dn9q4g` |
| `exa.getContents` | Render | `trn-08t4gdcfs185a58i000bsgkfg` |
| `exa.search` | Render | `trn-08t4gdcfs125a58i000bsgkf0` |
| `gmail.draftReply` | Local CLI | `trn-dcfs42ve8m8a07ebs6kg` |
| `gmail.getFullThread` | Local CLI | `trn-dcfs4pve8m8b5ofjeu4g` |
| `gmail.labelThread` | Local CLI | `trn-dcfs3vfe8m8a07ebs6jg`, `trn-dcfs417e8m8a07ebs6k0` |
| `gmail.search` | Local CLI | `trn-dcfs4ove8m8b5ofjeu40` |
| `notion.getPage` | Local CLI | `trn-dcfs3i7e8m8a07ebs6hg` |
| `notion.listBlocks` | Local CLI | `trn-dcfs3jfe8m8a07ebs6i0` |
| `notion.upsertByProperty` | Local CLI | `trn-dcfs3cne8m8a07ebs6gg`, `trn-dcfs3fve8m8a07ebs6h0` |

## Published infrastructure packages on December 14, 2026

A clean npm install of HTTP 0.2.2 and Render 0.3.3
registered 22 tasks together. The local Render CLI provisioned a native
Node service twice. Both calls returned the same service and live deploy.
The binary download returned exactly four bytes (`00 01 80 ff`). We deleted
the service and project, confirmed repeat deletion and checked both were gone.

| Task | Successful local run IDs |
| --- | --- |
| `render.createProject` | `trn-dcfs5afe8m8bo498g0ag`, `trn-dcfs5ane8m8bo498g0b0`, `trn-dcfs5lfe8m8c7crduci0`, `trn-dcfs5lne8m8c7crducig` |
| `render.provisionService` | `trn-dcfs5ave8m8bo498g0bg`, `trn-dcfs5m7e8m8c7crducj0` |
| `render.getService` | `trn-dcfs5jve8m8bo498g0d0`, `trn-dcfs5mne8m8c7crduckg` |
| `render.getDeployDiagnostics` | `trn-dcfs5k7e8m8bo498g0dg`, `trn-dcfs5mve8m8c7crducl0` |
| `http.download` | `trn-dcfs5o7e8m8cagoa09cg` |
| `render.deleteResource` | `trn-dcfs5pne8m8cbdvqsip0`, `trn-dcfs5pve8m8cbdvqsipg` |
| `render.deleteProject` | `trn-dcfs5qfe8m8cbdvqsiq0`, `trn-dcfs5qne8m8cbdvqsiqg` |

## Infrastructure checks on December 14, 2026

Render Workflows ran 13 operations against disposable resources in the playground.
We tested Postgres 0.4.2 and Key Value 0.3.1 at `d4bb5a4`. HTTP ran at `b0c640f` after
fixing binary corruption. The local Render CLI ran six control plane operations
with the native service fix at `b0c640f`. These two fixes were tested from source.
The original download converted four bytes into eight and the original native
service request received HTTP 400.

- A query containing a space reached the endpoint intact. Two linked pages returned three items in order.
- The four downloaded bytes matched the source, including two bytes invalid in UTF-8.
- A 202 response triggered a retry. The next attempt matched the ready flag and HTTP 200.
- A repeated migration did nothing. An upsert changed one row. A transaction committed both writes and a forced duplicate key rolled back the preceding update.
- The value read back correctly and disappeared after expiry.
- One of two contenders acquired the lock. The wrong token failed to release it. Reacquisition succeeded after expiry.
- Repeating native Node provisioning reused the project, service and live deploy. Diagnostics returned that deploy and ten log lines.
- Render rejected deletion of a nonempty project. After service removal, project deletion succeeded. Both repeat deletes reported the resource already missing.

We removed the test services, projects, database, Key Value instance and workflow
connection variables. The table shows one successful run per operation. Delete
IDs refer to the first successful deletion. The expected failures appear below.

| Task | Runner | Run ID |
| --- | --- | --- |
| `http.download` | Render | `trn-08t4gdcfrfh7gf9hg00as8md0` |
| `http.paginate` | Render | `trn-08t4gdcfrfgda58i000bsgk90` |
| `http.poll` | Render | `trn-08t4gdcfrfhuensj000af88n0` |
| `http.request` | Render | `trn-08t4gdcfrfb7gf9hg00as8mcg` |
| `kv.expire` | Render | `trn-08t4gdcfrbita58i000bsgk7g` |
| `kv.get` | Render | `trn-08t4gdcfrbk4r2ptg00dn9ps0` |
| `kv.lock` | Render | `trn-08t4gdcfrbo6ensj000af88jg` |
| `kv.set` | Render | `trn-08t4gdcfrbheensj000af88eg` |
| `kv.unlock` | Render | `trn-08t4gdcfrbp6ensj000af88kg` |
| `postgres.migrate` | Render | `trn-08t4gdcfrbi6ensj000af88g0` |
| `postgres.query` | Render | `trn-08t4gdcfrbomensj000af88k0` |
| `postgres.transaction` | Render | `trn-08t4gdcfrbl6ensj000af88hg` |
| `postgres.upsert` | Render | `trn-08t4gdcfrbjmensj000af88gg` |
| `render.createProject` | Local CLI | `trn-dcfrdsfe8m84jntkpge0` |
| `render.deleteProject` | Local CLI | `trn-dcfrfrfe8m86nk5lq73g` |
| `render.deleteResource` | Local CLI | `trn-dcfrfqne8m86nk5lq72g` |
| `render.getDeployDiagnostics` | Local CLI | `trn-dcfrdtfe8m84jntkpggg` |
| `render.getService` | Local CLI | `trn-dcfrdt7e8m84jntkpgg0` |
| `render.provisionService` | Local CLI | `trn-dcfrchfe8m83k3k2g1r0` |

- Expected failure of `postgres.transaction` in `trn-08t4gdcfrbls8raq000dpuuv0` after 4 attempts.
- Expected failure of `render.deleteProject` in `trn-dcfrfo7e8m86nk5lq720` after 4 attempts.

## Issue triage checks on December 14, 2026

The hosted issue triage entry point ran individual tasks at `f6abe6e` with GitHub
0.8.1 and LLM 0.8.2. GitHub returned four public issues from microsoft/vscode.
Fetching #353428 returned the matching number and URL. The local Render CLI
2.43.0 ran a real label write on a disposable issue. A separate read confirmed
the label, then we removed it and closed the issue.

OpenAI gpt-4o-mini classified a synthetic regression as a bug and summarized
the CSV export failure. Strict extraction returned exactly the expected three
fields and values (issue 42, CSV, HTTP 500). These checks cover separate tasks.

Slack 0.4.0 ran on the local Render CLI. A test transport forwarded the pack’s
Web API requests through an authenticated Slack connector. We checked both
message timestamps in channel history, added a reaction to the thread root and
matched it by emoji and timestamp. We removed both messages and the reaction.
This covers real Slack effects. It leaves bot authentication, delayed retries
and hosted delivery untested.

| Task | Runner | Run ID |
| --- | --- | --- |
| `github.applyLabels` | Local CLI | `trn-dcfqti7e8m85gf8hld00` |
| `github.getIssue` | Render | `trn-08t4gdcfqtm5a58i000bsgjv0` |
| `github.getIssue` | Local CLI | `trn-dcfqtive8m85gf8hld0g` |
| `github.listNewIssues` | Render | `trn-08t4gdcfqtds8raq000dpuuo0` |
| `llm.classify` | Render | `trn-08t4gdcfqv9lfd7bs73aabu9g` |
| `llm.extractStrict` | Render | `trn-08t4gdcfqv9ngf9hg00as8lvg` |
| `llm.summarize` | Render | `trn-08t4gdcfqv9lfd7bs73aabu90` |
| `slack.addReaction` | Local CLI | `trn-dcfr0p7e8m8cf4657plg` |
| `slack.awaitReaction` | Local CLI | `trn-dcfr0s7e8m8cf4657pm0` |
| `slack.openThread` | Local CLI | `trn-dcfr0jve8m8cf4657pl0` |
| `slack.postMessage` | Local CLI | `trn-dcfr10fe8m8cf4657pmg` |

## Hosted approval flow on December 10, 2026

Render run `frn-08t4gdcdcbtdfd7bs73cl41q0` completed with one `slack.openThread` child, two reaction reads, one ten-second sleep and one `slack.postMessage` child. Submitting the same idempotency key returned the original run ID. Slack responses came from a fixture. The local Render runner also completed the same flow.

In task run `trn-08t4gdcdcbu6ensj000eh0l1g`, the parent intentionally failed after its child finished. Its two attempts returned distinct child run IDs.

## Historical summary

- **E2E verified: 9 tasks**, out of 520 across 47 packs — the `examples/issue-triage` path, plus `examples/deep-research` (`scrape.fetch`, `scrape.extract`, `llm.complete`, `notion.upsertPage`).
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
> Note: this table still lists the original ~86-task surface. The rest of the 520 source
> tasks (and the webhook adapters) are unit-tested and dev-server-registered but not
> enumerated here yet — that is a separate tracker-reconciliation pass. The dated records above cover additional tasks.

The partial tables below preserve the original checks. Use the machine-readable records for current counts.

---

## Task packages

Legend per row: **Unit** · **E2E** (blank = not yet). "Via" names the example that verified it.

### tasks-llm
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `llm.classify` | ✅ | ✅ | issue-triage |
| `llm.summarize` | ✅ | ✅ | issue-triage |
| `llm.extractStrict` | ✅ | ✅ | Hosted task check |
| `llm.complete` | ✅ | ✅ | deep-research |
| `llm.costReport` | ✅ | ✅ | Wave 5 on Render |
| `llm.embed` | ✅ | ✅ | Wave 5 on Render |
| `llm.extract` | ✅ | ✅ | Wave 5 on Render |
| `llm.openCostLedger` | ✅ | ✅ | Wave 5 on Render |
| `llm.loadSkill` | ✅ | ✅ | Wave 6 on Render |
| `llm.chat` | ✅ | ✅ | Wave 6 on Render |
| `llm.moderate` | ✅ | ✅ | Wave 6 on Render |
| `llm.rerank` | ✅ | ✅ | Wave 6 on Render |
| `llm.translate` | ✅ | ✅ | Wave 6 on Render |

### tasks-github
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `github.listNewIssues` | ✅ | ✅ | issue-triage |
| `github.getIssue` | ✅ | ✅ | Hosted task check |
| `github.applyLabels` | ✅ | ✅ | issue-triage (write path; runs only when `DRY_RUN=false`) |
| `github.openPR` | ✅ | ✅ | Wave 5 on Render |
| `github.reviewPR` | ✅ | ✅ | Wave 5 on Render |
| `github.mergeWhenGreen` | ✅ | ✅ | Wave 7 on Render |
| `github.dispatchWorkflow` | ✅ | ✅ | Wave 7 on Render |
| `github.searchCode` | ✅ | ✅ | Wave 5 on Render |
| `github.getRepository` | ✅ | ✅ | Wave 5 on Render |
| `github.ensureOrganizationRepository` | ✅ | ✅ | Wave 7 on Render |
| `github.updateRepository` | ✅ | ✅ | Wave 7 on Render |
| `github.deleteRepository` | ✅ | ✅ | Wave 7 on Render |
| `github.listOrganizationRepositories` | ✅ | ✅ | Wave 7 on Render |
| `github.getBranch` | ✅ | ✅ | Wave 7 on Render |
| `github.commitFiles` | ✅ | ✅ | Wave 5 on Render |
| `github.commitFile` | ✅ | ✅ | Wave 5 on Render |
| `github.createBranch` | ✅ | ✅ | Wave 5 on Render |
| `github.getFileContents` | ✅ | ✅ | Wave 5 on Render |
| `github.listPRs` | ✅ | ✅ | Wave 5 on Render |
| `github.listTree` | ✅ | ✅ | Wave 5 on Render |
| `github.searchRepositories` | ✅ | ✅ | Wave 5 on Render |
| `github.updateIssue` | ✅ | ✅ | Wave 5 on Render |
| `github.getPR` | ✅ | ✅ | Wave 7 on Render |
| `github.createIssue` | ✅ | ✅ | Wave 7 on Render |
| `github.commentOnIssue` | ✅ | ✅ | Wave 7 on Render |
| `github.deleteBranch` | ✅ | ✅ | Wave 7 on Render |

### tasks-slack
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `slack.postMessage` | ✅ | ✅ | issue-triage |
| `slack.openThread` | ✅ | ✅ | Local Slack connector |
| `slack.updateMessage` | ✅ | ✅ | Wave 8 on Render |
| `slack.awaitReaction` | ✅ | ✅ | Local Slack connector |
| `slack.addReaction` | ✅ | ✅ | Local Slack connector |
| `slack.uploadFile` | ✅ | ✅ | Wave 8 on Render |
| `slack.listChannelHistory` | ✅ | ✅ | Wave 8 on Render |
| `slack.awaitReply` | ✅ | ✅ | Wave 8 on Render |
| `slack.getPermalink` | ✅ | ✅ | Wave 8 on Render |
| `slack.scheduleMessage` | ✅ | ✅ | Wave 8 on Render |

### tasks-notion
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `notion.getPage` | ✅ | ✅ | Local CLI, connector, Dec 14 |
| `notion.upsertByProperty` | ✅ | ✅ | Local CLI, connector, Dec 14 |
| `notion.queryDatabase` | ✅ | ✅ | Wave 5 on Render |
| `notion.queryDataSource` | ✅ | ✅ | Wave 5 on Render |
| `notion.upsertPage` | ✅ | ✅ | deep-research |
| `notion.appendBlock` | ✅ | ✅ | Wave 5 on Render (deep-research, durable-agent) |
| `notion.pageToMarkdown` | ✅ | ✅ | Wave 5 on Render (deep-research) |
| `notion.createComment` | ✅ | ✅ | Wave 5 on Render |
| `notion.listComments` | ✅ | ✅ | Wave 5 on Render |
| `notion.listBlocks` | ✅ | ✅ | Local CLI, connector, Dec 14 |
| `notion.listUsers` | ✅ | ✅ | Wave 5 on Render |
| `notion.updateProperties` | ✅ | ✅ | Wave 5 on Render |
| `notion.createDatabase` | ✅ | ✅ | Wave 6 on Render |
| `notion.search` | ✅ | ✅ | Wave 6 on Render |
| `notion.archivePage` | ✅ | ✅ | Wave 6 on Render |

### tasks-sanity
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `sanity.query` | ✅ | ✅ | Wave 5 on Render |
| `sanity.getDocument` | ✅ | ✅ | Wave 5 on Render |
| `sanity.getDocuments` | ✅ | ⬜ | |
| `sanity.createDocument` | ✅ | ✅ | Wave 5 on Render |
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
| `http.download` | ✅ | ✅ | Render, Dec 14 |
| `http.paginate` | ✅ | ✅ | Render, Dec 14 |
| `http.request` | ✅ | ✅ | Render, Dec 14 |
| `http.poll` | ✅ | ✅ | Render, Dec 14 |
| `http.webhookVerify` | ✅ | ✅ | Wave 6 on Render |
| `http.graphql` | ✅ | ✅ | Wave 6 on Render |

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

### tasks-exa
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `exa.answer` | ✅ | ✅ | Render, Dec 14 |
| `exa.getContents` | ✅ | ✅ | Render, Dec 14 |
| `exa.search` | ✅ | ✅ | Render, Dec 14 |
| `exa.startAgent` | ✅ | ✅ | Wave 9 on Render |
| `exa.awaitAgent` | ✅ | ✅ | Wave 9 on Render |
| `exa.cancelAgent` | ✅ | ✅ | Wave 9 on Render |
| `exa.createWebset` | ✅ | ✅ | Wave 9 on Render |
| `exa.awaitWebset` | ✅ | ✅ | Wave 9 on Render |
| `exa.listWebsetItems` | ✅ | ✅ | Wave 9 on Render |
| `exa.createWebsetMonitor` | ✅ | ✅ | Wave 9 on Render |
| `exa.cancelWebset` | ✅ | ✅ | Wave 9 on Render |
| `exa.deleteWebset` | ✅ | ✅ | Wave 9 on Render |

### tasks-gmail
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `gmail.draftReply` | ✅ | ✅ | Local CLI, connector, Dec 14 |
| `gmail.getFullThread` | ✅ | ✅ | Local CLI, connector, Dec 14 |
| `gmail.labelThread` | ✅ | ✅ | Local CLI, connector, Dec 14 |
| `gmail.search` | ✅ | ✅ | Local CLI, connector, Dec 14 |
| `gmail.draft` | ✅ | ✅ | Wave 8 on Render |
| `gmail.label` | ✅ | ✅ | Wave 8 on Render |
| `gmail.send` | ✅ | ✅ | Wave 8 on Render |
| `gmail.listLabels` | ✅ | ✅ | Wave 5 on Render |
| `gmail.getMessage` | ✅ | ✅ | Wave 8 on Render |
| `gmail.reply` | ✅ | ✅ | Wave 8 on Render |
| `gmail.getThread` | ✅ | ✅ | Wave 8 on Render |
| `gmail.awaitReply` | ✅ | ✅ | Wave 8 on Render |
| `gmail.forward` | ✅ | ✅ | Wave 8 on Render |
| `gmail.createLabel` | ✅ | ✅ | Wave 8 on Render |
| `gmail.archive` | ✅ | ✅ | Wave 8 on Render |
| `gmail.trash` | ✅ | ✅ | Wave 8 on Render |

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
| `render.createProject` | ✅ | ✅ | Local CLI, Dec 14 |
| `render.deleteProject` | ✅ | ✅ | Local CLI, Dec 14 |
| `render.getService` | ✅ | ✅ | Local CLI, Dec 14 |
| `render.triggerDeploy` | ✅ | ✅ | Wave 7 on Render |
| `render.awaitDeploy` | ✅ | ✅ | Wave 7 on Render |
| `render.awaitInitialDeployId` | ✅ | ✅ | Wave 7 on Render |
| `render.scaleService` | ✅ | ✅ | Wave 7 on Render |
| `render.suspendService` | ✅ | ✅ | Wave 7 on Render |
| `render.resumeService` | ✅ | ✅ | Wave 7 on Render |
| `render.provisionPostgres` | ✅ | ✅ | Wave 7 on Render |
| `render.provisionKeyValue` | ✅ | ✅ | Wave 6 on Render |
| `render.createPrivateService` | ✅ | ✅ | Wave 7 on Render |
| `render.ensureService` | ✅ | ✅ | Wave 7 on Render, provisioning Phase-1 subtask (ADR-0025) |
| `render.provisionService` | ✅ | ✅ | Local CLI, Dec 14 |
| `render.deleteResource` | ✅ | ✅ | Local CLI, Dec 14 |
| `render.getDeployDiagnostics` | ✅ | ✅ | Local CLI, Dec 14 |

### tasks-render-kv
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `kv.expire` | ✅ | ✅ | Render, Dec 14 |
| `kv.get` | ✅ | ✅ | Render, Dec 14 |
| `kv.lock` | ✅ | ✅ | Render, Dec 14 |
| `kv.set` | ✅ | ✅ | Render, Dec 14 |
| `kv.unlock` | ✅ | ✅ | Render, Dec 14 |
| `kv.incr` | ✅ | ✅ | Wave 6 on Render |
| `kv.listPush` | ✅ | ✅ | Wave 6 on Render |
| `kv.listRange` | ✅ | ✅ | Wave 6 on Render |
| `kv.delete` | ✅ | ✅ | Wave 6 on Render |

### tasks-render-postgres *(first-party data plane — ADR-0015; pgvector ops per ADR-0028)*
| Task | Unit | E2E | Via |
| --- | --- | --- | --- |
| `postgres.migrate` | ✅ | ✅ | Render, Dec 14 |
| `postgres.query` | ✅ | ✅ | Render, Dec 14 |
| `postgres.transaction` | ✅ | ✅ | Render, Dec 14 |
| `postgres.upsert` | ✅ | ✅ | Render, Dec 14 |
| `postgres.setupVectorStore` | ✅ | ✅ | Wave 5 on Render |
| `postgres.upsertVectors` | ✅ | ✅ | Wave 5 on Render |
| `postgres.searchVectors` | ✅ | ✅ | Wave 5 on Render |
| `postgres.deleteVectors` | ✅ | ✅ | Wave 5 on Render |
| `postgres.execute` | ✅ | ✅ | Wave 5 on Render |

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
