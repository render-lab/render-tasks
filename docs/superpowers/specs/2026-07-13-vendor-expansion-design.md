# Vendor Expansion Design

**Date:** 2026-07-13  
**Status:** Approved for implementation planning  
**Scope:** 18 vendor packs, excluding Vercel

This spec expands the Render Tasks catalog with the agent-development and modern
application vendors selected during planning. Each pack covers the vendor's most
important workflow actions instead of stopping at a four-task sample.

The rollout adds about 210 tasks across six independently executable waves. The
surfaces remain curated around durable orchestration. They do not mirror every vendor
endpoint.

## Package contract

Every pack follows the repository contract in [`AGENTS.md`](../../../AGENTS.md):

- Use one namespaced task per file.
- Export both the wrapped task and raw `*Impl`.
- Pass only JSON-serializable DTOs across task boundaries.
- Inject a vendor port and construct the default client lazily.
- Keep `@renderinc/sdk` as an exact peer dependency.
- Disable vendor retries and define durable retry policies in `retry.ts`.
- Read credentials only on first use.
- Keep Tier 1 tests hermetic.
- Put vendor webhook adapters behind a registration-free `./webhooks` export.

Each package includes:

- `src/types.ts`
- `src/client.ts`
- `src/retry.ts`
- `src/index.ts`
- One source file per task
- `src/webhooks/` when the vendor has a trustworthy verification mechanism
- `test/tasks.test.ts`
- `test/webhooks.test.ts` when applicable
- `README.md`
- `package.json`
- `tsconfig.json`

## Surface selection rules

Include an operation when it meets at least one of these conditions:

- It starts, observes, cancels, or retrieves results from asynchronous work.
- It is part of the vendor's primary object lifecycle.
- It provides a common read or search operation needed by other tasks.
- It enables an approval, recovery, or human-review workflow.
- It has vendor-specific idempotency, pagination, or webhook behavior worth hiding.

Exclude operations that only pass through a rarely used endpoint. Callers can use
`tasks-http` for those operations.

## Durability rules

Task retry depends on operation semantics:

- Retry read-only operations after network errors, rate limits, and server errors.
- Retry writes only when a stable external ID, idempotency key, or convergent update
  makes replay safe.
- Set retries to zero for creates that can duplicate billable or external work.
- Split asynchronous work into trigger, await, result, and cancel tasks where the
  vendor supports those stages.
- Use fixed-interval durable retry for await tasks.
- Normalize repeated delete and cancel operations to success when the resource is
  already gone or terminal.

## Cross-cutting constraints

### Node.js baseline

Current E2B packages require Node.js 20.18.1 or later. Implementation raises the
repository baseline from Node.js 18 to Node.js 20.18.1 instead of pinning obsolete E2B
packages or rebuilding E2B protocols.

This change requires an ADR because it changes a contributor and runtime requirement.

### Artifact and media handoff

Wave 2 adds generic bounded text, binary, and collection helpers to `tasks-core` for
Browserbase and E2B diagnostic artifacts. Wave 4 adds a separate media contract for
ElevenLabs, Replicate, and Cloudinary. Media tasks use URL-based sources and signed
upload destinations by default. Bounded base64 remains available for small artifacts
only.

Implementation defines shared JSON shapes for:

- URL and bounded data-URI sources
- Signed PUT destinations
- Bounded base64 results
- Content type, byte count, and truncation metadata

The generic bounded-output rule and media-specific handoff contract each require an ADR.
The media contract builds on the generic byte-limit mechanism without adding media
vocabulary to `tasks-core`.

### Payload limits

Workflow arguments and results remain below the 4 MB platform limit. Every task that
returns documents, logs, query results, screenshots, or binary content accepts explicit
limits and rejects oversized output with corrective guidance.

## Wave 1: Research and retrieval

### `tasks-firecrawl`

Ship 12 tasks:

- `firecrawl.scrape`
- `firecrawl.map`
- `firecrawl.search`
- `firecrawl.startCrawl`
- `firecrawl.awaitCrawl`
- `firecrawl.cancelCrawl`
- `firecrawl.startBatchScrape`
- `firecrawl.awaitBatchScrape`
- `firecrawl.cancelBatchScrape`
- `firecrawl.getJobResults`
- `firecrawl.startExtract`
- `firecrawl.awaitExtract`

Use direct HTTP because the official SDK retries, polls, and paginates internally.
Trigger tasks use zero retries unless Firecrawl provides a recoverable idempotency key.
Ship a signed webhook adapter for crawl, batch, and extraction events.

### `tasks-exa`

Ship 12 tasks:

- `exa.search`
- `exa.getContents`
- `exa.answer`
- `exa.startAgent`
- `exa.awaitAgent`
- `exa.cancelAgent`
- `exa.createWebset`
- `exa.awaitWebset`
- `exa.cancelWebset`
- `exa.listWebsetItems`
- `exa.createWebsetMonitor`
- `exa.deleteWebset`

Use the official SDK without its convenience waiters. Require an external ID when
creating a Webset so retries can find the existing resource. Ship a signed Websets
webhook adapter.

## Wave 2: Agent execution

### `tasks-e2b`

Ship 12 tasks:

- `e2b.createSandbox`
- `e2b.getSandbox`
- `e2b.pauseSandbox`
- `e2b.resumeSandbox`
- `e2b.killSandbox`
- `e2b.runCommand`
- `e2b.runCode`
- `e2b.writeFiles`
- `e2b.readFile`
- `e2b.listFiles`
- `e2b.getSandboxLogs`
- `e2b.getSandboxMetrics`

Only sandbox IDs cross task boundaries. Every operation reconnects internally. Require
an idempotency key for sandbox creation and store it in reserved metadata for
find-or-create behavior. Command and code execution use zero retries.

Do not ship E2B webhooks in the first version. Lifecycle polling and explicit cleanup
cover the selected surface.

### `tasks-browserbase`

Ship 12 tasks:

- `browserbase.createContext`
- `browserbase.deleteContext`
- `browserbase.createSession`
- `browserbase.getSession`
- `browserbase.closeSession`
- `browserbase.runActions`
- `browserbase.captureScreenshot`
- `browserbase.uploadFiles`
- `browserbase.listDownloads`
- `browserbase.getDownload`
- `browserbase.getSessionLogs`
- `browserbase.getSessionReplay`

Only session and context IDs cross task boundaries. Use the official SDK with internal
retries disabled, plus `playwright-core` for short-lived CDP connections. Require an
idempotency key for session creation. Never retry browser actions automatically because
a repeated click or submission can create an external side effect.

Browserbase does not provide a general session-completion webhook, so this pack uses
polling.

## Wave 3: Vector data and evaluation

### `tasks-pinecone`

Ship 12 tasks:

- `pinecone.provisionIndex`
- `pinecone.deleteIndex`
- `pinecone.createNamespace`
- `pinecone.listNamespaces`
- `pinecone.deleteNamespace`
- `pinecone.upsertVectors`
- `pinecone.fetchVectors`
- `pinecone.deleteVectors`
- `pinecone.search`
- `pinecone.startImport`
- `pinecone.awaitImport`
- `pinecone.cancelImport`

Use the official SDK with retries disabled. Provisioning uses find-or-create by index
name and validates immutable settings. Vector upserts are retry-safe by vector ID.
Imports use explicit trigger, await, and cancel tasks.

Pinecone imports require polling, so the pack does not need a webhook adapter.

### `tasks-braintrust`

Ship 12 tasks:

- `braintrust.ensureDataset`
- `braintrust.upsertDatasetRows`
- `braintrust.listDatasetRows`
- `braintrust.deleteDatasetRows`
- `braintrust.runEval`
- `braintrust.ensureExperiment`
- `braintrust.logExperimentResults`
- `braintrust.summarizeExperiment`
- `braintrust.gateExperiment`
- `braintrust.addFeedback`
- `braintrust.getReviewProgress`
- `braintrust.awaitReview`

Use the REST interface to avoid the CLI and transpiler dependency tree. Eval inputs
reference saved Braintrust functions because executable callbacks cannot cross a task
boundary. Stable row IDs make dataset and experiment writes retry-safe.

Do not ship a webhook adapter until Braintrust provides a signed event contract.

### `tasks-langsmith`

Ship 12 tasks:

- `langsmith.ensureDataset`
- `langsmith.upsertExamples`
- `langsmith.listExamples`
- `langsmith.ensureExperiment`
- `langsmith.logExperimentRuns`
- `langsmith.closeExperiment`
- `langsmith.getExperimentStats`
- `langsmith.gateExperiment`
- `langsmith.addFeedback`
- `langsmith.createComparison`
- `langsmith.startReview`
- `langsmith.awaitReview`

Use a thin SDK and REST hybrid. Require stable IDs for examples, runs, and feedback.
Human review uses an explicit start and await lifecycle. Ship a signed adapter only for
LangSmith Engine events. Do not imply that unsigned automation webhooks are verified.

## Wave 4: Voice and media

### `tasks-elevenlabs`

Ship 12 tasks:

- `elevenlabs.listVoices`
- `elevenlabs.cloneVoice`
- `elevenlabs.deleteVoice`
- `elevenlabs.createSpeech`
- `elevenlabs.transformVoice`
- `elevenlabs.createSoundEffect`
- `elevenlabs.isolateAudio`
- `elevenlabs.createDubbing`
- `elevenlabs.getDubbing`
- `elevenlabs.awaitDubbing`
- `elevenlabs.exportDubbing`
- `elevenlabs.deleteDubbing`

Use the official SDK with retries disabled. Media generation and voice creation use zero
retries because replay can duplicate charges or resources. Dubbing uses trigger, status,
await, export, and cleanup operations. Ship the signed ElevenLabs webhook adapter for
supported event families.

### `tasks-replicate`

Ship 12 tasks:

- `replicate.createPrediction`
- `replicate.getPrediction`
- `replicate.awaitPrediction`
- `replicate.cancelPrediction`
- `replicate.createTraining`
- `replicate.getTraining`
- `replicate.awaitTraining`
- `replicate.cancelTraining`
- `replicate.uploadFile`
- `replicate.getFile`
- `replicate.deleteFile`
- `replicate.getModel`

Use the official SDK without `replicate.run()`. Keep prediction and training lifecycle
stages observable. Create and upload tasks use zero retries. Map temporary file outputs
to URLs and document their expiration. Ship the signed Replicate webhook adapter.

### `tasks-cloudinary`

Ship 12 tasks:

- `cloudinary.uploadAsset`
- `cloudinary.uploadLargeAsset`
- `cloudinary.replaceAsset`
- `cloudinary.getAsset`
- `cloudinary.searchAssets`
- `cloudinary.updateAsset`
- `cloudinary.renameAsset`
- `cloudinary.deleteAsset`
- `cloudinary.restoreAssets`
- `cloudinary.generateDerivatives`
- `cloudinary.addTags`
- `cloudinary.removeTags`

Use the official SDK. Require deterministic public IDs for retry-safe uploads.
Keep replacement separate because it is intentionally destructive and non-idempotent.
Cloudinary completes asynchronous derivative work through notifications rather than a
polling endpoint. Ship a signed webhook adapter and do not invent an await task.

## Wave 5: Modern application operations

### `tasks-datadog`

Ship 12 tasks:

- `datadog.searchMonitors`
- `datadog.getMonitor`
- `datadog.awaitMonitorRecovery`
- `datadog.createIncident`
- `datadog.getIncident`
- `datadog.updateIncident`
- `datadog.createIncidentTodo`
- `datadog.updateIncidentTodo`
- `datadog.scheduleDowntime`
- `datadog.cancelDowntime`
- `datadog.postEvent`
- `datadog.searchEvents`

Use direct HTTP. Reads, recovery polling, cancellation, and absolute updates are
retry-safe. Incident, todo, downtime, and event creation use zero retries.

Datadog does not provide general webhook signing. If the pack ships an adapter, label it
as caller-configured shared-secret authentication rather than vendor signature
verification.

### `tasks-launchdarkly`

Ship 12 tasks:

- `launchdarkly.createFlag`
- `launchdarkly.getFlag`
- `launchdarkly.setFlagEnabled`
- `launchdarkly.setFlagRollout`
- `launchdarkly.addFlagTarget`
- `launchdarkly.removeFlagTarget`
- `launchdarkly.createApprovalRequest`
- `launchdarkly.getApprovalRequest`
- `launchdarkly.reviewApprovalRequest`
- `launchdarkly.awaitApproval`
- `launchdarkly.applyApprovalRequest`
- `launchdarkly.scheduleFlagChange`

Use direct HTTP. Represent LaunchDarkly instructions as a documented discriminated
union. Flag updates converge and can retry. Approval creation, review, apply, and
scheduled changes use zero retries unless the endpoint provides a recoverable operation
identity. Ship the signed LaunchDarkly webhook adapter.

### `tasks-workos`

Ship 12 tasks:

- `workos.createOrganization`
- `workos.updateOrganization`
- `workos.createInvitation`
- `workos.revokeInvitation`
- `workos.createPortalLink`
- `workos.listDirectories`
- `workos.getDirectoryUser`
- `workos.listDirectoryUsers`
- `workos.listDirectoryGroups`
- `workos.listGroupUsers`
- `workos.listEvents`
- `workos.awaitEvent`

Use direct HTTP unless the pinned official SDK can disable retries. Do not expose the
deprecated embedded `DirectoryUser.groups` field. Resolve memberships through the group
listing tasks. Prefer the ordered Events API for reconciliation and ship the signed
WorkOS webhook adapter for event-driven flows.

### `tasks-posthog`

Ship 12 tasks:

- `posthog.capture`
- `posthog.captureBatch`
- `posthog.identify`
- `posthog.groupIdentify`
- `posthog.evaluateFlags`
- `posthog.createFeatureFlag`
- `posthog.updateFeatureFlag`
- `posthog.runQuery`
- `posthog.awaitQuery`
- `posthog.createExport`
- `posthog.awaitExport`
- `posthog.createAnnotation`

Use direct HTTP instead of the process-oriented Node client. Ingestion tasks use zero
retries unless every event has a stable identity verified to deduplicate correctly.
Queries and exports use explicit run and await stages.

Do not ship a generic PostHog webhook adapter because PostHog does not define one
outbound signature contract.

## Wave 6: Enterprise workflows

### `tasks-salesforce`

Ship 12 tasks:

- `salesforce.getRecord`
- `salesforce.queryRecords`
- `salesforce.createRecord`
- `salesforce.updateRecord`
- `salesforce.upsertRecord`
- `salesforce.deleteRecord`
- `salesforce.submitBulkIngest`
- `salesforce.submitBulkQuery`
- `salesforce.getBulkJob`
- `salesforce.awaitBulkJob`
- `salesforce.getBulkResults`
- `salesforce.cancelBulkJob`

Use direct HTTP against a pinned Salesforce API version. Prefer external-ID upsert in
durable workflows. Bulk submission uses zero retries because Salesforce does not provide
a job-creation idempotency key. Await and result retrieval stay separate because result
sets can be large and paginated.

Do not ship a generic webhook adapter. Salesforce Change Data Capture and Platform
Events use streaming APIs rather than a signed HTTP webhook contract.

### `tasks-zendesk`

Ship 11 tasks:

- `zendesk.getTicket`
- `zendesk.searchTickets`
- `zendesk.createTicket`
- `zendesk.updateTicket`
- `zendesk.replyToTicket`
- `zendesk.listTicketComments`
- `zendesk.startBulkUpdate`
- `zendesk.getJobStatus`
- `zendesk.awaitJob`
- `zendesk.incrementalExportTickets`
- `zendesk.verifyWebhook`

Use direct HTTP. Ticket and reply creation use zero retries. Safe updates use Zendesk's
concurrency fields and surface conflicts for caller review. Bulk jobs have no cancel
operation, so the pack does not invent one. Ship a signed Zendesk webhook adapter.

### `tasks-snowflake`

Ship nine tasks:

- `snowflake.query`
- `snowflake.execute`
- `snowflake.insertRows`
- `snowflake.executeMany`
- `snowflake.submitStatement`
- `snowflake.getStatementStatus`
- `snowflake.awaitStatement`
- `snowflake.getStatementResults`
- `snowflake.cancelStatement`

Use the Snowflake SQL API instead of the connection-oriented Node driver. Require a
caller-generated request ID for every submission and resend it with Snowflake's retry
flag. Preserve fixed-point values, timestamps, and large integers as strings. Keep result
partitions explicit.

Snowflake does not need a webhook adapter.

### `tasks-twilio`

Ship 10 tasks:

- `twilio.sendMessage`
- `twilio.getMessage`
- `twilio.listMessages`
- `twilio.awaitMessageDelivery`
- `twilio.cancelScheduledMessage`
- `twilio.replyToConversation`
- `twilio.listConversationMessages`
- `twilio.startVerification`
- `twilio.checkVerification`
- `twilio.verifyWebhook`

Use the official helper library with automatic retries disabled. Message, conversation,
and verification writes use zero retries because replay can send duplicates or consume
verification attempts. Delivery polling supports `sent`, `delivered`, and `read` targets.
Ship the official Twilio request-validation adapter.

## Composition examples

Each wave includes one hermetic cross-package example:

1. `research-agent`: Firecrawl, Exa, LLM, and Notion
2. `browser-code-agent`: Browserbase and E2B
3. `rag-release-gate`: Pinecone, Braintrust, LangSmith, and LLM
4. `ai-media-pipeline`: Replicate, Cloudinary, and ElevenLabs
5. `guarded-release-response`: LaunchDarkly, Datadog, PostHog, and WorkOS
6. `support-data-ops`: Zendesk, Salesforce, Snowflake, Twilio, and LLM

An example lands only after every package it composes has passed its package-level build
and tests.

## Verification

Every package must pass:

```bash
pnpm -C packages/<package> build
pnpm -C packages/<package> test
pnpm -C packages/<package> typecheck
```

Every wave must pass:

```bash
pnpm -r build
pnpm -r test
pnpm -r typecheck
```

Live tests remain opt-in behind `RUN_LIVE=1`. Unit tests do not count as end-to-end
verification in `docs/verification-tracker.md`.

## Planning handoff

Create one implementation plan per wave. Each plan defines exact DTO fields, port
interfaces, retry constants, task files, webhook contracts, test cases, README
environment tables, example files, and verification commands.

Wave 1 can execute on the current Node.js baseline. Wave 2 lands the Node.js 20.18.1
baseline and generic bounded-output ADRs. Waves 3 through 6 depend on that baseline.
Wave 4 additionally lands the media handoff ADR and contract package before its vendor
packs.
