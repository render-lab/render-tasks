# Architecture Decision Records

These ADRs record the load-bearing decisions behind Render Tasks — the *why* that
[`AGENTS.md`](../../AGENTS.md) turns into rules. They capture decisions already made (mostly
in [`proposal.md`](../../proposal.md)) in one durable,
linkable place so a new contributor or coding agent doesn't re-litigate them.

Format is lightweight [MADR](https://adr.github.io/madr/)/Nygard-style: Context, Decision,
Consequences. Each ADR states its current status.

| # | Decision |
| --- | --- |
| [0001](0001-sdk-peer-dependency-shared-registry.md) | `@renderinc/sdk` is a peer dependency, so all packages share one TaskRegistry |
| [0002](0002-namespaced-task-names.md) | Task names are namespaced as `namespace.taskName` |
| [0003](0003-json-serializable-dtos.md) | Only JSON-serializable DTOs cross a task boundary |
| [0004](0004-export-wrapped-task-and-raw-impl.md) | Export both the wrapped task and the raw `*Impl` |
| [0005](0005-baked-in-retry-vendor-retries-off.md) | Each task bakes in a retry policy; vendor SDK retries are off |
| [0006](0006-provider-agnostic-llm-contract.md) | LLM tasks are provider-agnostic via model-prefixed strings |
| [0007](0007-env-contract-and-fail-fast.md) | Each package declares an env contract; credentials are read lazily at first use |
| [0008](0008-poc-scope-task-packs-only.md) | Scope the POC to task packs, TypeScript, and a single service |
| [0009](0009-trigger-layer.md) | The trigger layer is separate cron + HTTP services, not part of the workflow |
| [0010](0010-two-tier-testing.md) | Two-tier testing: hermetic unit tests by default, opt-in live integration tests |
| [0011](0011-composition-tests-in-example-package.md) | Composition tests and their fakes live in the example package that composes them |
| [0012](0012-durable-agent-loop.md) | The durable agent loop drives tasks — steps and tool calls are Render subtasks |
| [0013](0013-vendor-first-package-shape.md) | Default to vendor (brand) packs; capability packs only for an enumerated list of commodities |
| [0014](0014-shared-task-core-mechanism-library.md) | A shared `tasks-core` library holds mechanism (HTTP client, poll helpers); retry tuning and DTO mapping stay per-package |
| [0015](0015-render-first-party-primitive-packs.md) | Render primitives are first-party packs (`tasks-render-postgres`, `tasks-render-kv`, `tasks-render` control-plane), superseding the generic `tasks-postgres`/`tasks-keyvalue` |
| [0016](0016-transactional-comms-vendor-first.md) | Transactional comms (email, SMS, push) are vendor-first (`tasks-resend`, `tasks-twilio`, `tasks-fcm`); removes the `tasks-email` capability exception |
| [0017](0017-vendor-packs-own-webhook-adapters.md) | Vendor packs own webhook adapters under registration-free subpaths |
| [0018](0018-idempotent-provision-find-or-create.md) | Provision tasks are idempotent by name (find-or-create), then poll — the durable retry must not spawn duplicate resources |
| [0019](0019-node-20-18-1-baseline.md) | Require Node.js 20.18.1 or later across development, builds, tests, and workflow runtime |
| [0020](0020-bounded-task-artifact-handoff.md) | Generic task artifacts use bounded base64 binary, bounded UTF-8 text with truncation metadata, and explicit collection limits |
| [0021](0021-node-22-12-baseline.md) | Require Node.js 22.12 or later across development, builds, tests, workflow runtime, and the website |
| [0022](0022-bounded-media-handoff.md) | A registration-free `@render-lab/media-contract` owns media sources, destinations, results, and the 1 MiB inline cap; URL and signed-PUT handoff is the default |
| [0023](0023-notion-data-source-api.md) | Notion tasks use the 2025 data-source API |
| [0024](0024-render-orchestration-verbs-not-api-mirror.md) | Render control-plane tasks expose orchestration verbs, not API mirrors |
| [0025](0025-bounded-429-backoff-and-two-phase-provision.md) | Bounded in-process 429 backoff in the shared HTTP client + two-phase `provisionService` (`render.ensureService` subtask runs once, deploy re-poll by id) — fixes the Render 429 storm; bounded exception to ADR-0005 |
| [0026](0026-llm-skills-instruction-injection.md) | LLM skills are pinned instruction injection (verbatim SKILL.md text into the prompt), not a full sandboxed harness |
| [0027](0027-run-scoped-llm-cost-ledger.md) | Run-scoped LLM cost ledger over Render KV: correlation travels as a `ledger` string in task inputs, leaf tasks append best-effort, composing packs forward the id |
| [0028](0028-pgvector-ops-in-render-postgres-pack.md) | pgvector ops (`setupVectorStore`/`upsertVectors`/`searchVectors`/`deleteVectors`) live in `tasks-render-postgres`, not a separate pack or generic capability |
| [0029](0029-sdk-1.0-task-context.md) | Migrate to `@renderinc/sdk` 1.0: every task function takes `TaskContext` first, chained runs go through `ctx.run`, and module-level `defaultDeps` that dispatch become context factories |
| [0030](0030-notion-relations-return-page-ids.md) | Notion `relation` columns read as an array of related page ids; `simplifyProperty` stays pure and no task resolves ids to titles |

| [0030](0030-cross-language-contracts-and-drift.md) | Share behavioral fixtures across languages and report drift against recorded per-package Python baselines |
| [0031](0031-sdk-peer-range.md) | `@renderinc/sdk` is a `^1.0.0` peer (never a dependency), built and tested against the latest 1.x; supersedes the exact pin of ADR-0001 and ADR-0029 |
| [0032](0032-orchestrator-retries.md) | Retry individual operations in task orchestrators |
| [0033](0033-task-verification.md) | Record verification per task and language |
| [0034](0034-uncertain-writes.md) | Avoid automatic retries after uncertain writes |
| [0035](0035-node-22-19-baseline.md) | Require Node.js 22.19 or later and test the minimum alongside the Node 24 default |

## Adding an ADR

1. Copy [`0000-adr-template.md`](0000-adr-template.md) to the next number,
   `NNNN-kebab-title.md`.
2. Write Context / Decision / Consequences; keep it to about half a page.
3. Add a row to the table above.
4. If the decision changes a rule in [`AGENTS.md`](../../AGENTS.md), update that file too.
5. Never edit an Accepted ADR to reverse it — add a new one and mark the old one
   `Superseded by ADR-XXXX`.
