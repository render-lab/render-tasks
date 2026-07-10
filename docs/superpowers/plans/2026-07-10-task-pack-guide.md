# Task Pack Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an end-to-end guide for vendors and contributors who create task packs in this monorepo, then link it from the root README.

**Architecture:** Create one task-oriented document that translates the repository contract into an ordered workflow. Keep `AGENTS.md` and the ADRs authoritative, use current packages as examples, and avoid duplicating volatile package catalogs or release details.

**Tech Stack:** Markdown, pnpm workspace conventions, TypeScript package examples, Render Workflows, and `@render-lab/triggers`.

## Global constraints

- Follow the Render style guide for headings, lists, links, punctuation, word usage, and product terminology.
- Treat `AGENTS.md` as the operational source of truth and the ADRs as the rationale.
- Cover contributions to this monorepo, not independently published third-party packs.
- Describe webhook support as expected for webhook-capable vendors, with exceptions explained in the PR.
- Do not define package publishing or release automation because the repository has no release workflow.
- Do not modify unrelated working-tree changes.
- Do not create a Git commit unless the user explicitly requests one.

---

### Task 1: Write the task pack guide

**Files:**
- Create: `docs/build-a-task-pack.md`
- Reference: `AGENTS.md`
- Reference: `docs/task-surface-roadmap.md`
- Reference: `docs/verification-tracker.md`
- Reference: `docs/adr/README.md`
- Reference: `packages/tasks-slack/`
- Reference: `packages/tasks-github/src/webhooks/index.ts`
- Reference: `packages/tasks-core/README.md`

**Interfaces:**
- Consumes: Existing package contract, ADR decisions, package layouts, and verification commands.
- Produces: A standalone construction guide at `docs/build-a-task-pack.md`.

- [ ] **Step 1: Confirm the guide does not already exist**

Run:

```bash
test ! -e docs/build-a-task-pack.md
```

Expected: Exit code 0.

- [ ] **Step 2: Create the page title and introduction**

Start the file with:

```markdown
# Build a Task Pack

Use this guide to add a task pack to this monorepo. A task pack wraps a vendor or
capability API in namespaced, durable tasks for Render Workflows.

Before you begin, read the [package contract](../AGENTS.md#the-package-contract-hard-rules).
This guide puts those rules in implementation order. The contract and
[architecture decisions](adr/README.md) remain the source of truth.
```

- [ ] **Step 3: Add the pack-shape decision**

Add a “Choose the pack shape” section that:

- Defaults to one vendor per pack.
- Limits capability packs to the exceptions named in `AGENTS.md`.
- Identifies Render primitives as first-party packs.
- Links ADRs 0013, 0015, and 0016.
- Directs contributors to `catalog.md` and `docs/task-surface-roadmap.md`.
- Tells contributors to choose a focused initial surface instead of mirroring an entire vendor SDK.

- [ ] **Step 4: Add the scaffold procedure**

Add a “Scaffold the package” section with:

```text
packages/tasks-<vendor>/
  package.json
  tsconfig.json
  README.md
  src/
    index.ts
    types.ts
    client.ts
    retry.ts
    <taskName>.ts
  test/
    tasks.test.ts
```

Explain the reference choices:

- `tasks-slack` for a fetch-based vendor pack
- `tasks-github` or `tasks-linear` for an SDK-backed vendor pack
- `tasks-llm` only for an approved capability pack
- `tasks-render-postgres` for a first-party Render primitive

State that `pnpm-workspace.yaml` already includes `packages/*`, so contributors run `pnpm install` but do not edit the workspace file.

Include a minimal `package.json` example with:

- `@render-lab/tasks-<vendor>` naming
- ESM entry points
- `files: ["dist"]`
- `build`, `typecheck`, and `test` scripts
- Exact `@renderinc/sdk` peer dependency matching the repository version
- The same SDK version as a development dependency
- Vendor SDKs and `@render-lab/tasks-core` as regular dependencies only when used

- [ ] **Step 5: Add the task implementation procedure**

Add an “Implement a task” section that covers, in order:

1. Define JSON-serializable input and output DTOs in `types.ts`.
2. Define an injected vendor port and `defaultDeps` in `client.ts`.
3. Read credentials lazily at first use.
4. Disable vendor SDK retries.
5. Add vendor-appropriate durable retry policies in `retry.ts`.
6. Implement `<taskName>Impl(input, deps = defaultDeps)`.
7. Wrap the implementation with `task({ name: "namespace.taskName", retry }, taskNameImpl)`.
8. Export both symbols from `src/index.ts`.

Include one concise TypeScript example that demonstrates the complete wrapped-task and raw-implementation pattern. Keep imports at the top of the module.

- [ ] **Step 6: Add testing and documentation guidance**

Add sections that require:

- Hermetic `*.test.ts` tests with fakes injected at the port boundary
- No secrets or network in `pnpm -r test`
- Optional `*.live.test.ts` tests guarded by `describe.skipIf(!process.env.RUN_LIVE)`
- Composition tests in the example package that composes multiple packs
- A package README with install instructions, task table, environment contract, and extension/testing notes
- An example workflow when it proves a useful cross-pack composition

Explain that live tests do not count as E2E verification unless a real run succeeds and the contributor updates `docs/verification-tracker.md`.

- [ ] **Step 7: Add webhook adapter guidance**

Add an “Add a webhook adapter” section for webhook-capable vendors. Require:

- `src/webhooks/index.ts`
- `package.json` export map for `./webhooks`
- Optional peer dependency on `@render-lab/triggers`, plus a development dependency
- Signature verification against the raw body
- Constant-time comparison when supported by the vendor scheme
- Mapping to `{ task, args }` or `null`
- Event-to-workflow routing in the consuming trigger service
- Hermetic signature and event-mapping tests

Include a warning that the webhook subpath must not import the package root, call `task()`, initialize a vendor client, or read credentials at import time.

Contrast a trigger-layer `WebhookAdapter` with the workflow-side `http.webhookVerify` task so contributors do not put verification in the wrong process.

- [ ] **Step 8: Add gotchas and the pre-PR checklist**

Add a “Common gotchas” section covering:

- Duplicate SDK copies and unpinned SDK peers
- Import-time credential reads
- Vendor objects crossing task boundaries
- Task-name collisions
- Nested vendor retries
- Missing root exports
- Package-root imports from webhook subpaths
- Parsed-body webhook signature checks
- Network-dependent default tests

Add a “Verify the pack” checklist with:

```bash
pnpm -C packages/tasks-<vendor> build
pnpm -C packages/tasks-<vendor> typecheck
pnpm -C packages/tasks-<vendor> test
pnpm -r build
pnpm -r test
```

Also require contributors to:

- Update `catalog.md` and `docs/task-surface-roadmap.md` for a shipped pack.
- Add an ADR only for a new architectural decision or hard-rule change.
- Update `docs/verification-tracker.md` only after a real vendor call succeeds.
- Run the local Render Workflows task-registration check when practical.

- [ ] **Step 9: Check the guide for forbidden drift and placeholders**

Run:

```bash
rg -n "TBD|TODO|placeholder|publish|npm publish|easy|simple" docs/build-a-task-pack.md
```

Expected: No unresolved placeholders, release instructions, or unsupported ease claims. Review any legitimate matches such as “simple DTO” manually and reword them.

### Task 2: Link and verify the guide

**Files:**
- Modify: `README.md`
- Verify: `docs/build-a-task-pack.md`

**Interfaces:**
- Consumes: The guide created in Task 1.
- Produces: A discoverable contributor entry point from the repository README.

- [ ] **Step 1: Add the README link**

Near “The package contract,” add a short paragraph:

```markdown
Building a new integration? Follow [Build a Task Pack](docs/build-a-task-pack.md) for
package structure, implementation steps, webhook adapters, testing, and the pre-PR
checklist.
```

Do not duplicate the guide’s instructions in the README.

- [ ] **Step 2: Verify internal links**

Run:

```bash
python - <<'PY'
from pathlib import Path
import re

for source in (Path("README.md"), Path("docs/build-a-task-pack.md")):
    text = source.read_text()
    for target in re.findall(r"\[[^\]]+\]\(([^)#]+)(?:#[^)]+)?\)", text):
        if "://" in target or target.startswith("mailto:"):
            continue
        path = (source.parent / target).resolve()
        assert path.exists(), f"{source}: missing {target}"
print("internal Markdown links resolve")
PY
```

Expected:

```text
internal Markdown links resolve
```

- [ ] **Step 3: Check edited Markdown files**

Run the editor linter against:

- `docs/build-a-task-pack.md`
- `README.md`

Expected: No new diagnostics.

- [ ] **Step 4: Review the final diff**

Run:

```bash
git diff -- docs/build-a-task-pack.md README.md
```

Expected: One new guide and one focused README link, with no unrelated changes.
