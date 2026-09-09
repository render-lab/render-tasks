# ADR Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the duplicate-numbered facades ADR, strike `tasks-embed` from the closed capability list, and record the `search.web` rejection — so the other three plans argue from accurate docs.

**Architecture:** Documentation only. No package code changes, no tests to write beyond the existing `pnpm -r test` staying green. The facades ADR is renumbered to 0030 (free — zero inbound references), a new ADR-0031 records two roadmap corrections, and four stale references are updated.

**Tech Stack:** Markdown. `git mv` for the renumber.

**Spec:** `docs/superpowers/specs/2026-09-01-capability-pack-slate-design.md` (Workstream 0)

## Global Constraints

- Never edit an Accepted ADR to reverse it — add a new ADR and mark the old `Superseded by ADR-XXXX`. Renumbering an unreferenced misfiled copy is a filing correction, not a reversal.
- Every new ADR gets a row in `docs/adr/README.md`.
- ADR bodies stay at about half a page: Context / Decision / Consequences.
- `pnpm -r build && pnpm -r test` must pass before finishing.

---

### Task 1: Renumber the facades ADR to 0030 and index it

**Files:**
- Delete: `docs/adr/0014-capability-packs-as-facades.md`
- Rename: `docs/adr/0018-capability-packs-as-facades.md` → `docs/adr/0030-capability-packs-as-facades.md`
- Modify: `docs/adr/README.md` (add one row after the `0029` row)

**Interfaces:**
- Consumes: nothing.
- Produces: `docs/adr/0030-capability-packs-as-facades.md` — the canonical facades ADR. Plans for Workstreams 1–3 cite it as ADR-0030.

- [ ] **Step 1: Confirm the two copies differ and that 0018's is the current one**

Run:
```bash
diff docs/adr/0014-capability-packs-as-facades.md docs/adr/0018-capability-packs-as-facades.md
```
Expected: a diff. The `0018` copy must be the one that does NOT mention `tasks-email` or `tasks-keyvalue` as live capability exceptions. If that is reversed, keep the other copy instead and note it in the commit message.

- [ ] **Step 2: Confirm zero inbound references, so the renumber is safe**

Run:
```bash
grep -rn "capability-packs-as-facades" --include="*.md" --include="*.ts" . | grep -v node_modules | grep -v docs/superpowers
```
Expected: no output (the only hits are inside `docs/superpowers/`, which this plan updates itself). If any other file references either path, add a step to update it before renaming.

- [ ] **Step 3: Delete the stale copy and rename the current one**

```bash
git rm docs/adr/0014-capability-packs-as-facades.md
git mv docs/adr/0018-capability-packs-as-facades.md docs/adr/0030-capability-packs-as-facades.md
```

- [ ] **Step 4: Retitle the renumbered ADR and fix its self-references**

In `docs/adr/0030-capability-packs-as-facades.md`, change the H1 from:
```markdown
# ADR-0018: Capability packs may be facades over vendor packs; delegate to impls
```
to:
```markdown
# ADR-0030: Capability packs may be facades over vendor packs; delegate to impls
```

Then add this note directly under the `- **Deciders:** Raph` line:
```markdown
- **Note:** Originally misfiled twice, as `0014-` and `0018-capability-packs-as-facades.md`,
  colliding with ADR-0014 (`tasks-core`) and ADR-0018 (idempotent provision). Renumbered to
  0030 on 2026-09-01. The decision itself is unchanged; only the filename and number moved.
```

Leave every `[ADR-0014](0014-shared-task-core-mechanism-library.md)` link in the body alone — those correctly point at the `tasks-core` ADR.

- [ ] **Step 5: Add the missing index row**

In `docs/adr/README.md`, immediately after the `0029` row, add:
```markdown
| [0030](0030-capability-packs-as-facades.md) | Capability packs may be facades over vendor packs, delegating to `*Impl` so one durable run and one retry owner per call |
```

- [ ] **Step 6: Verify the index has no duplicate numbers**

Run:
```bash
grep -oE '^\| \[[0-9]{4}\]' docs/adr/README.md | sort | uniq -d
ls docs/adr/*.md | grep -oE '/[0-9]{4}' | sort | uniq -d
```
Expected: no output from either command.

- [ ] **Step 7: Commit**

```bash
git add docs/adr/
git commit -m "docs(adr): renumber misfiled facades ADR to 0030 and add its index row"
```

---

### Task 2: ADR-0031 — strike tasks-embed, reject search.web

**Files:**
- Create: `docs/adr/0031-strike-embed-and-search-capabilities.md`
- Modify: `docs/adr/README.md` (add one row after `0030`)

**Interfaces:**
- Consumes: `docs/adr/0030-capability-packs-as-facades.md` from Task 1.
- Produces: `docs/adr/0031-strike-embed-and-search-capabilities.md`. Task 3 updates the docs this ADR decides.

- [ ] **Step 1: Gather the evidence the ADR cites, so the numbers are real**

Run:
```bash
grep -n "llm.embed\|llm.rerank" packages/tasks-llm/src/embed.ts packages/tasks-llm/src/rerank.ts
grep -n "Provider-prefixed embeddings model" packages/tasks-llm/src/types.ts
grep -n "exa\.\|firecrawl\." examples/research-agent/src/pipeline.ts
```
Expected: `llm.embed` and `llm.rerank` are registered task names; `types.ts` documents a provider-prefixed embeddings model; `research-agent` uses `exa.search` for discovery and `firecrawl.startBatchScrape` for extraction. If any of these no longer hold, stop and re-check the spec's Findings section before writing the ADR.

- [ ] **Step 2: Write the ADR**

Create `docs/adr/0031-strike-embed-and-search-capabilities.md`:
```markdown
# ADR-0031: Strike `tasks-embed`; reject a `search.web` capability

- **Status:** Accepted
- **Date:** 2026-09-01
- **Deciders:** Raph

## Context

[ADR-0013](0013-vendor-first-package-shape.md) enumerated a closed list of capability
exceptions and deferred one candidate explicitly: a thin `search.web` facade over
`tasks-exa`/`tasks-tavily`, to be added "if real swap-demand appears — but only then, never
speculatively." Two entries on that list have since been settled by what actually shipped,
and were never removed from the roadmap.

**`tasks-embed` is already built, inside `tasks-llm`.** `llm.embed`
(`packages/tasks-llm/src/embed.ts`) takes a provider-prefixed embeddings model
(`openai/text-embedding-3-small`, `packages/tasks-llm/src/types.ts:96`) and returns one
vector per input text; `llm.rerank` covers the retrieval half. A separate `tasks-embed` pack
would duplicate a shipped surface — the duplication `docs/task-surface-roadmap.md` warns
against under "No duplication across packs: one home per capability."

**`search.web` has no swap-demand evidence.** A survey of all 506 registered task names found
six packs exposing a `.search` task (`exa`, `firecrawl`, `gdrive`, `gmail`, `notion`,
`pinecone`) — but they are web search, in-product search, and vector search: a shared verb,
not a shared contract. `examples/research-agent` is the only example importing two search
vendors, and it uses them for *different jobs* — `exa.search` to discover source URLs, then
`firecrawl.startBatchScrape` to extract them. That is composition, not swapping.

## Decision

**Strike `tasks-embed` from the closed capability list.** Embeddings live in `tasks-llm`,
which already resolves providers by model prefix per
[ADR-0006](0006-provider-agnostic-llm-contract.md). If a non-LLM embedding provider ever
needs a home, it is a vendor pack.

**Reject `search.web`, and close ADR-0013's deferred clause.** Search stays vendor-first:
`tasks-exa`, `tasks-firecrawl`, and any future `tasks-tavily` own their full-fidelity
surfaces. Reopening this needs new evidence — an example that swaps one search vendor for
another behind a shared call, not one that composes two for different jobs.

This **amends the closed list in ADR-0013** without reversing its rule: vendor-first is still
the default and the list is still closed, now with two fewer entries. It does not affect
`tasks-storage`, `tasks-eval`, or native `tasks-rag`, which remain on the list.

## Consequences

- The closed list becomes: `tasks-llm`, `tasks-http`, `tasks-scrape`, `tasks-storage`, plus
  orchestration primitives `tasks-agent`, `tasks-eval`, `tasks-mcp`, native `tasks-rag`.
  (`tasks-keyvalue` was struck earlier by [ADR-0015](0015-render-first-party-primitive-packs.md).)
- Four stale references to `tasks-embed` as "not yet built" are corrected, so the roadmap
  stops advertising a pack that will never ship.
- A future `tasks-rag` gets its embedding input from `llm.embed` rather than a sibling
  capability pack — one fewer package in that composition.
- The recurring "should search be a capability?" question now has a recorded answer with the
  evidence attached, instead of an open deferral.

## References

- [ADR-0013](0013-vendor-first-package-shape.md) — the closed list this amends, and the
  deferred `search.web` clause this closes.
- [ADR-0006](0006-provider-agnostic-llm-contract.md) — the model-prefix resolution `llm.embed` uses.
- Evidence: `packages/tasks-llm/src/embed.ts`, `packages/tasks-llm/src/rerank.ts`,
  `examples/research-agent/src/pipeline.ts`.
- Design spec: `docs/superpowers/specs/2026-09-01-capability-pack-slate-design.md`.
```

- [ ] **Step 3: Add the index row**

In `docs/adr/README.md`, after the `0030` row:
```markdown
| [0031](0031-strike-embed-and-search-capabilities.md) | Strike `tasks-embed` (shipped as `llm.embed`); reject a `search.web` capability — search stays vendor-first |
```

- [ ] **Step 4: Verify no duplicate numbers**

Run:
```bash
ls docs/adr/*.md | grep -oE '/[0-9]{4}' | sort | uniq -d
```
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add docs/adr/
git commit -m "docs(adr): 0031 — strike tasks-embed, reject search.web capability"
```

---

### Task 3: Correct the four stale `tasks-embed` references

**Files:**
- Modify: `catalog.md:28` (closed-list sentence), `catalog.md:110` (the `tasks-embed` table row), `catalog.md:39` (the OpenAI-endpoints sentence)
- Modify: `docs/task-surface-roadmap.md:75-77` (the "not yet built" note)
- Modify: `docs/build-a-task-pack.md:17` (the capability list)

**Interfaces:**
- Consumes: `docs/adr/0031-strike-embed-and-search-capabilities.md` from Task 2.
- Produces: docs whose capability list matches ADR-0031. Workstreams 1–3 read these.

- [ ] **Step 1: Locate every reference so none is missed**

Run:
```bash
grep -rn "tasks-embed" --include="*.md" . | grep -v node_modules | grep -v docs/superpowers
```
Expected: hits in `catalog.md` (lines ~28, ~39, ~110), `docs/task-surface-roadmap.md` (~75), `docs/build-a-task-pack.md` (~17), and `docs/adr/0013-vendor-first-package-shape.md`. **Leave the ADR-0013 hit alone** — an Accepted ADR records what was decided then; ADR-0031 is what amends it.

- [ ] **Step 2: Update `catalog.md`'s closed-list sentence**

Change:
```markdown
  pack**. This is the *exception*, and the list is closed: `tasks-llm`, `tasks-embed`,
  `tasks-storage`, `tasks-http`, `tasks-scrape` (plain fetch), plus orchestration primitives
  with no vendor to name (`tasks-agent`, `tasks-eval`, `tasks-mcp`, native `tasks-rag`).
```
to:
```markdown
  pack**. This is the *exception*, and the list is closed: `tasks-llm`,
  `tasks-storage`, `tasks-http`, `tasks-scrape` (plain fetch), plus orchestration primitives
  with no vendor to name (`tasks-agent`, `tasks-eval`, `tasks-mcp`, native `tasks-rag`).
  `tasks-embed` was struck by [ADR-0031](docs/adr/0031-strike-embed-and-search-capabilities.md)
  — embeddings ship as `llm.embed`.
```

- [ ] **Step 3: Update `catalog.md`'s OpenAI-endpoints sentence**

Change `endpoint in the capability pack (OpenAI's chat/embeddings live in `tasks-llm` / `tasks-embed`)` to:
```markdown
endpoint in the capability pack (OpenAI's chat and embeddings both live in `tasks-llm`)
```

- [ ] **Step 4: Replace `catalog.md`'s `tasks-embed` table row**

Delete the row:
```markdown
| `tasks-embed` | cap | `embed.text/image` | OpenAI, Cohere, Voyage | P2 | Commodity embeddings behind one surface; input side of `tasks-rag`. |
```
and update the `tasks-rag` row's Composes column from `` `tasks-embed` + a vector pack + `tasks-llm` `` to:
```markdown
| `tasks-rag` | cap | `rag.chunk/embed/index/retrieve/answer` | `tasks-llm` (`llm.embed`) + a vector pack | P2 | Native retrieval orchestration; fan-out embedding as parallel durable runs. Frameworks (LlamaIndex) are their own vendor packs. |
```

- [ ] **Step 5: Update the roadmap note**

Change:
```markdown
> Other enumerated capability exceptions not yet built: `tasks-embed`, `tasks-storage`
> (blob over S3/R2/GCS), plus orchestration primitives `tasks-eval`, `tasks-mcp`, native
> `tasks-rag`. See [`catalog.md`](../catalog.md). **`tasks-keyvalue` and the generic
```
to:
```markdown
> Other enumerated capability exceptions not yet built: `tasks-storage`
> (blob over S3/R2/GCS), plus orchestration primitives `tasks-eval`, `tasks-mcp`, native
> `tasks-rag`. See [`catalog.md`](../catalog.md). **`tasks-embed` was struck** by
> [ADR-0031](adr/0031-strike-embed-and-search-capabilities.md) — `llm.embed` and `llm.rerank`
> already ship it. **`tasks-keyvalue` and the generic
```

- [ ] **Step 6: Update the roadmap's cross-cutting duplication note**

Change `embeddings (`tasks-llm` vs a future `tasks-embed`) — flagged inline;` to:
```markdown
  embeddings (settled: `llm.embed` is the one home, ADR-0031) — flagged inline;
```

- [ ] **Step 7: Update `docs/build-a-task-pack.md`**

Change the capability list on line 17 from:
```markdown
listed in `AGENTS.md`: `tasks-llm`, `tasks-embed`, `tasks-storage`,
```
to:
```markdown
listed in `AGENTS.md`: `tasks-llm`, `tasks-storage`,
```

- [ ] **Step 8: Verify only the ADR-0013 historical reference remains**

Run:
```bash
grep -rn "tasks-embed" --include="*.md" . | grep -v node_modules | grep -v docs/superpowers
```
Expected: hits only in `docs/adr/0013-vendor-first-package-shape.md` (historical record), `docs/adr/0031-strike-embed-and-search-capabilities.md` (the new ADR), and the two "struck by ADR-0031" notes added above.

- [ ] **Step 9: Run the full check**

Run:
```bash
pnpm -r build && pnpm -r test
```
Expected: PASS. No package code changed, so this is a regression guard, not a new signal.

- [ ] **Step 10: Commit**

```bash
git add catalog.md docs/task-surface-roadmap.md docs/build-a-task-pack.md
git commit -m "docs: drop tasks-embed from the capability list per ADR-0031"
```

---

### Task 4: Update AGENTS.md's capability list

**Files:**
- Modify: `AGENTS.md` (the "Vendor-first package shape" bullet under Conventions)

**Interfaces:**
- Consumes: `docs/adr/0031-strike-embed-and-search-capabilities.md` from Task 2.
- Produces: an `AGENTS.md` whose enumerated commodities match ADR-0031. This is the file every agent reads first, so it is the one that most matters.

- [ ] **Step 1: Confirm the current wording**

Run:
```bash
grep -n "enumerated commodities" AGENTS.md
```
Expected: a line listing `tasks-llm`, `tasks-embed`, `tasks-storage`, `tasks-http`, `tasks-scrape`.

- [ ] **Step 2: Update the list**

Change:
```markdown
  Build a **capability** pack only for the enumerated commodities
  (`tasks-llm`, `tasks-embed`, `tasks-storage`, `tasks-http`, `tasks-scrape`, and orchestration
  primitives like `tasks-agent`).
```
to:
```markdown
  Build a **capability** pack only for the enumerated commodities
  (`tasks-llm`, `tasks-storage`, `tasks-http`, `tasks-scrape`, and orchestration
  primitives like `tasks-agent`, `tasks-eval`, `tasks-rag`). `tasks-embed` and a generic
  `search.web` were struck by [ADR-0031](docs/adr/0031-strike-embed-and-search-capabilities.md).
```

- [ ] **Step 3: Verify the ADR guidance section still reads correctly**

Run:
```bash
grep -n "ADR-0031\|tasks-embed" AGENTS.md
```
Expected: the updated bullet only. `AGENTS.md`'s "Don't write an ADR for routine work: … anything already covered by ADRs 0001–0008" line needs no change.

- [ ] **Step 4: Commit**

```bash
git add AGENTS.md
git commit -m "docs(agents): sync the enumerated capability list with ADR-0031"
```

---

## Self-Review

**Spec coverage.** Workstream 0's four decisions map to tasks: renumber + index → Task 1; ADR-0031 → Task 2; the `catalog.md` / roadmap / `build-a-task-pack.md` corrections → Task 3; `AGENTS.md` → Task 4 (added on review — the spec named three doc files but `AGENTS.md` carries the same list and is the file agents read first).

**Placeholders.** None. Every step has the literal before/after text or the exact command.

**Consistency.** ADR-0030 = facades (renumbered), ADR-0031 = the strike. Workstream 1–3 plans cite ADR-0032/0033/0034, leaving no gap. The `0018-idempotent-provision-find-or-create.md` and `0014-shared-task-core-mechanism-library.md` files are untouched, and their inbound references stay valid.
