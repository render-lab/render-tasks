# Capability Pack Slate — Plan Index

Four independent plans, ordered by dependency. Each produces working, testable software on
its own, so they can be executed one at a time or handed to different sessions.

**Spec for all four:** `docs/superpowers/specs/2026-09-01-capability-pack-slate-design.md`

| Order | Plan | Tasks | Why this position |
| --- | --- | --- | --- |
| 0 | [ADR cleanup](2026-09-01-adr-cleanup.md) | 4 | Docs-only. The other three plans cite ADR numbers this one fixes, and it retires a duplicate-numbered ADR that makes "ADR-0014"/"ADR-0018" ambiguous. Land it first or the later ADRs collide. |
| 1 | [tasks-eval](2026-09-01-tasks-eval.md) | 11 | Strongest evidence, and it proves the ADR-0030 facade pattern for the first time. Depends only on plan 0's numbering. |
| 2 | [tasks-storage](2026-09-01-tasks-storage.md) | 10 | Unblocks three shipped references and mints the first ADR-0022 destination. Independent of plans 1 and 3. |
| 3 | [tasks-rag](2026-09-01-tasks-rag.md) | 10 | All primitives already exist, so it is the cheapest to build — but it shares `examples/rag-release-gate` with plan 1, so it goes after to avoid two rewrites of the same file. |

## ADR numbers this slate claims

Reserved up front so the four plans do not collide:

| ADR | Plan | Subject |
| --- | --- | --- |
| 0030 | 0 | Capability packs as facades — **renumbered**, not new (was misfiled as both 0014 and 0018) |
| 0031 | 0 | Strike `tasks-embed`; reject a `search.web` capability |
| 0032 | 1 | `tasks-eval` as the first capability facade |
| 0033 | 2 | `tasks-storage` blob capability |
| 0034 | 3 | `tasks-rag` retrieval orchestration and fingerprint ownership |

## Shared coupling to watch

- **`examples/rag-release-gate`** is touched by plan 1 (Task 9) and plan 3 (Task 8). Plan 3's
  Task 8 Step 2 checks what plan 1 already did before choosing to extend it or create a new
  example. Running plan 3 before plan 1 means doing that rewrite twice.
- **`AGENTS.md`** is edited by plan 0 (Task 4, the capability list) and plan 3 (Task 9 Step 3,
  the leaf-task note). Different sections, so no conflict.
- **`docs/task-surface-roadmap.md`** gets a new `###` section from each of plans 1–3, plus the
  "not yet built" note trimmed by each. Sequential execution keeps that note correct at every
  step.

## One step no agent can finish

Each pack plan's final task ends with a **Trusted Publisher bootstrap** that needs interactive
`npm login` and publishes to a public registry. That step is flagged in all three plans as a
hand-off to the user — an agent should stop there rather than attempt it.

## Out of scope for the whole slate

- `tasks-mcp` — spike the static-registration question first (see the spec's Findings). No pack
  until that is answered.
- `tasks-anthropic` / `tasks-openai`, and repointing `tasks-llm` at them. Plan 1 proves the
  facade pattern; this is the follow-on that would apply it to `tasks-llm`.
- Multipart upload (`tasks-storage`), non-cosine vector metrics and pgvector column-name
  configurability (both deferred by ADR-0028).
