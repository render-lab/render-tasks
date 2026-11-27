# npm Package Publishing Implementation Plan

> **Superseded.** This plan describes a Changesets-based release flow that was not the one
> built. There is no `.changeset/` directory; releases run through
> `.github/workflows/publish.yml` and `scripts/publish-all.mjs` with npm Trusted
> Publishing. Read [Publishing Packages](publishing-packages.md) for how releases actually
> work. This file is kept as the record of the plan.

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> `superpowers:subagent-driven-development` (recommended) or
> `superpowers:executing-plans` to implement this plan task by task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish the 28 packages under `packages/` as public
`@render-lab/*` packages with independent semantic versions, Changesets release
pull requests, an initial `next` prerelease, and tokenless npm publishing from
GitHub Actions.

**Architecture:** Changesets records the intended semantic-version bump in each
feature pull request and maintains one release pull request. Merging that pull
request publishes only packages with new versions. The first prerelease uses an
authenticated maintainer session to create the npm packages. All later releases
use npm trusted publishing with GitHub Actions OpenID Connect (OIDC).

**Tech stack:** pnpm workspaces, Changesets, GitHub Actions, npm trusted
publishing, Node.js 24, and npm 11.5.1 or newer.

## Global constraints

- Keep `@renderinc/sdk` as a `^1.0.0` peer dependency in task packages ([ADR-0031](adr/0031-sdk-peer-range.md)).
- Keep all examples and the repository root private.
- Publish only workspace projects under `packages/`.
- Version packages independently. Do not use Changesets `fixed` or `linked`
  groups.
- Publish scoped packages with public access.
- Use `next` for the initial prerelease and `latest` for stable releases.
- Use the MIT License.
- Preserve `workspace:*` references in source manifests. pnpm must replace them
  with publishable versions when it packs each package.
- Run release jobs only on GitHub-hosted runners because npm trusted publishing
  does not support self-hosted runners.
- Use npm 11.5.1 or newer and Node.js 22.14.0 or newer for OIDC. The workflows
  use Node.js 24.
- Do not store a long-lived npm write token in GitHub.

---

## File map

Create these files:

- `.changeset/config.json`: Defines independent public package releases.
- `.changeset/README.md`: Explains how contributors add a changeset.
- `.changeset/initial-release.md`: Records the initial minor release for all 28
  packages. Changesets removes this file when it versions the prerelease.
- `.github/workflows/ci.yml`: Builds, type-checks, tests, and checks package
  contents for pull requests.
- `.github/workflows/release.yml`: Maintains the release pull request and
  publishes through npm trusted publishing.
- `LICENSE`: Contains the MIT License.
- `docs/versioning-policy.md`: Defines the public API boundary and the exact
  rules for patch, minor, and major releases.
- `docs/adr/0019-independent-package-releases.md`: Records the release and
  versioning decision.

Modify these files:

- `package.json`: Adds Changesets dependencies and release scripts.
- `pnpm-lock.yaml`: Locks the latest Changesets dependencies.
- `packages/*/package.json`: Adds publish metadata and resets unpublished
  versions before generating the prerelease.
- `README.md`: Documents contributor and maintainer release flows.
- `AGENTS.md`: Adds the changeset requirement to the package contract.
- `docs/adr/README.md`: Adds ADR-0019 to the index.

Changesets generates these files:

- `.changeset/pre.json`: Tracks the active `next` prerelease.
- `packages/*/CHANGELOG.md`: Records package-specific releases.

## Versioning policy

Apply the highest bump required by any change in a package. Review the effect on
consumers, not the size of the diff.

### Public API boundary

Treat these elements as public API:

- Package and subpath exports
- Exported functions, types, and constants
- Task names and namespaces
- Task input and output DTOs
- Required environment variables and runtime requirements
- Documented behavior, error behavior, and retry semantics

### No package release

Do not add a package changeset for:

- Tests that do not change shipped behavior
- Private examples
- Repository CI and development tooling
- ADRs and repository-level documentation
- Internal refactors that do not change emitted files or observable behavior

A package README change requires a patch because npm displays and distributes
that README with the package.

### Patch release

Use `patch` for backward-compatible corrections:

- Fixing behavior that contradicts the documented contract
- Improving performance without changing results or timing guarantees
- Refactoring internals without changing public types or behavior
- Updating package documentation or examples
- Widening a compatible dependency or peer-dependency range
- Updating a dependency without changing this package's public contract

A security fix follows the same compatibility rule. Security importance does
not determine the semantic-version bump.

### Minor release

Use `minor` for backward-compatible additions:

- Adding a task, export, or subpath
- Adding an optional input field or configuration option
- Adding an output field without removing or changing existing fields
- Adding support for another provider, event, or runtime
- Adding an optional environment variable
- Deprecating an API without removing it

Before `1.0.0`, also use `minor` for a breaking change. Start the changeset
summary with `BREAKING:` and describe the required consumer migration. This
repository treats `0.x` packages as unstable, so `0.2.0` can break consumers of
`0.1.x`.

### Major release

At or after `1.0.0`, use `major` for an incompatible public API change:

- Removing or renaming a task, export, or subpath
- Adding a required input field or environment variable
- Removing an output field or changing a field's meaning or type
- Changing a task name or namespace
- Narrowing accepted input or a peer-dependency range
- Dropping a supported Node.js version or module format

Do not use `major` before `1.0.0`. Use the pre-1.0 breaking-change rule under
minor releases.

### Internal dependency releases

Let Changesets apply patch bumps to dependents when a released internal
dependency no longer satisfies its published range. Do not add a manual
changeset for the dependent unless its own public behavior or API also changes.

## Task 1: Configure Changesets

**Files:**

- Modify: `package.json`
- Modify: `pnpm-lock.yaml`
- Create: `.changeset/config.json`
- Create: `.changeset/README.md`

**Interfaces:**

- Produces: `pnpm changeset`, `pnpm version:packages`, `pnpm release`, and
  prerelease commands used by contributors and CI.

- [ ] **Step 1: Install the current Changesets CLI**

Run:

```bash
pnpm add -Dw @changesets/cli@latest
```

Expected: `package.json` includes `@changesets/cli` in `devDependencies`, and
pnpm updates `pnpm-lock.yaml`.

- [ ] **Step 2: Add the root release scripts**

Add these scripts to the root `package.json`:

```json
{
  "changeset": "changeset",
  "version:packages": "changeset version",
  "pre:enter": "changeset pre enter next",
  "pre:exit": "changeset pre exit",
  "release": "changeset publish",
  "pack:check": "pnpm --filter './packages/*' publish --dry-run --no-git-checks"
}
```

Keep the existing build, type-check, test, clean, and development scripts.

- [ ] **Step 3: Configure independent releases**

Create `.changeset/config.json`:

```json
{
  "$schema": "https://unpkg.com/@changesets/config@latest/schema.json",
  "changelog": "@changesets/cli/changelog",
  "commit": false,
  "fixed": [],
  "linked": [],
  "access": "public",
  "baseBranch": "main",
  "updateInternalDependencies": "patch",
  "bumpVersionsWithWorkspaceProtocolOnly": true,
  "privatePackages": {
    "version": false,
    "tag": false
  }
}
```

- [ ] **Step 4: Document changeset creation**

Create `.changeset/README.md` with these rules:

- Run `pnpm changeset` for a user-visible package change.
- Select every affected public package.
- Follow `docs/versioning-policy.md` when selecting bump types.
- Before `1.0.0`, use `minor` for a breaking change and start its summary with
  `BREAKING:`.
- At or after `1.0.0`, use `major` for a breaking change.
- Add an empty changeset with `pnpm changeset --empty` for changes that do not
  affect published packages.
- Do not select private examples.

- [ ] **Step 5: Verify the configuration**

Run:

```bash
pnpm changeset status
```

Expected: Changesets reads all public packages without reporting a
configuration error.

- [ ] **Step 6: Commit the tooling**

```bash
git add package.json pnpm-lock.yaml .changeset/config.json .changeset/README.md
git commit -m "chore(release): configure independent package versioning"
```

## Task 2: Add package publication metadata

**Files:**

- Create: `LICENSE`
- Modify: `packages/*/package.json`

**Interfaces:**

- Produces: Public npm manifests tied to
  `https://github.com/render-lab/render-tasks`.

- [ ] **Step 1: Add the MIT License**

Create `LICENSE` with the standard MIT License text. Use the current year and
`Render Lab` as the copyright holder:

```text
Copyright (c) 2026 Render Lab
```

- [ ] **Step 2: Add common metadata to every public package**

Add these fields to each `packages/*/package.json`:

```json
{
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/render-lab/render-tasks.git",
    "directory": "packages/tasks-agent"
  },
  "homepage": "https://github.com/render-lab/render-tasks#readme",
  "bugs": {
    "url": "https://github.com/render-lab/render-tasks/issues"
  },
  "publishConfig": {
    "access": "public"
  }
}
```

The example is for `packages/tasks-agent/package.json`. Set
`repository.directory` to the exact workspace path for every other package,
such as `packages/tasks-core` or `packages/triggers`. Do not add this metadata
to private examples.

- [ ] **Step 3: Confirm the public package set**

Run:

```bash
pnpm --filter './packages/*' list --depth -1
```

Expected: The command lists these 28 packages:

- `@render-lab/tasks-agent`
- `@render-lab/tasks-cloudflare`
- `@render-lab/tasks-core`
- `@render-lab/tasks-discord`
- `@render-lab/tasks-figma`
- `@render-lab/tasks-gcal`
- `@render-lab/tasks-gdrive`
- `@render-lab/tasks-github`
- `@render-lab/tasks-gitlab`
- `@render-lab/tasks-gmail`
- `@render-lab/tasks-http`
- `@render-lab/tasks-hubspot`
- `@render-lab/tasks-intercom`
- `@render-lab/tasks-jira`
- `@render-lab/tasks-linear`
- `@render-lab/tasks-llm`
- `@render-lab/tasks-notion`
- `@render-lab/tasks-pagerduty`
- `@render-lab/tasks-render`
- `@render-lab/tasks-render-kv`
- `@render-lab/tasks-render-postgres`
- `@render-lab/tasks-resend`
- `@render-lab/tasks-scrape`
- `@render-lab/tasks-sentry`
- `@render-lab/tasks-shopify`
- `@render-lab/tasks-slack`
- `@render-lab/tasks-stripe`
- `@render-lab/triggers`

- [ ] **Step 4: Inspect package contents**

Run:

```bash
pnpm -r build
pnpm pack:check
```

Expected: Every package dry run succeeds, includes `dist`, and excludes source,
tests, local environment files, and workspace examples.

- [ ] **Step 5: Commit the metadata**

```bash
git add LICENSE packages/*/package.json
git commit -m "chore(packages): add public npm metadata"
```

## Task 3: Add CI and release automation

**Files:**

- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/release.yml`

**Interfaces:**

- Consumes: Root build, type-check, test, package-check, and release scripts.
- Produces: Pull request validation, a Changesets release pull request, Git
  tags, GitHub releases, and npm publications.

- [ ] **Step 1: Add pull request CI**

Create `.github/workflows/ci.yml` with:

- `pull_request` as the trigger.
- `contents: read` as the only permission.
- A GitHub-hosted Ubuntu runner.
- `actions/checkout`, `pnpm/action-setup`, and `actions/setup-node`, pinned to
  current major versions.
- Node.js 24 and the pnpm version from the root `packageManager` field.
- `pnpm install --frozen-lockfile`.
- `pnpm -r build`.
- `pnpm -r typecheck`.
- `pnpm -r test`.
- `pnpm pack:check`.

The job must stop on the first failed command.

- [ ] **Step 2: Add the release workflow**

Create `.github/workflows/release.yml` with:

- A `push` trigger limited to `main`.
- A `workflow_dispatch` trigger for recovery.
- A job-level condition of `vars.NPM_PUBLISH_ENABLED == 'true'`.
- `contents: write`, `pull-requests: write`, and `id-token: write`
  permissions.
- A concurrency group named `npm-release-main` with
  `cancel-in-progress: false`.
- A GitHub-hosted Ubuntu runner.
- The same checkout, pnpm, Node.js 24, install, build, type-check, test, and
  package-check steps as CI.
- `npm install --global npm@latest` before publishing.
- `changesets/action` pinned to its current major version.
- `publish: pnpm release`.
- No `NPM_TOKEN` variable or secret.

The repository variable prevents the workflow from publishing before the
one-time npm bootstrap and trusted-publisher setup are complete.

- [ ] **Step 3: Verify the workflow syntax locally**

Run:

```bash
pnpm exec prettier --check .github/workflows/ci.yml .github/workflows/release.yml
```

If Prettier is not installed, parse both files with an available YAML parser
instead of adding a formatting dependency only for this check.

Expected: Both workflow files parse successfully.

- [ ] **Step 4: Commit the workflows**

```bash
git add .github/workflows/ci.yml .github/workflows/release.yml
git commit -m "ci: add package validation and release workflows"
```

## Task 4: Record the release policy

**Files:**

- Create: `docs/versioning-policy.md`
- Create: `docs/adr/0019-independent-package-releases.md`
- Modify: `docs/adr/README.md`
- Modify: `AGENTS.md`
- Modify: `README.md`

**Interfaces:**

- Produces: Durable contributor and maintainer instructions.

- [ ] **Step 1: Add the versioning policy**

Create `docs/versioning-policy.md` using the exact rules in this plan's
Versioning policy section. Include:

- The public API boundary
- Changes that require no package release
- Patch, minor, and major criteria with examples
- The rule that breaking changes use `minor` before `1.0.0`
- The requirement to prefix pre-1.0 breaking summaries with `BREAKING:`
- The rule that Changesets manages internal dependent bumps

State that the highest applicable bump wins when one package contains multiple
types of change.

- [ ] **Step 2: Add ADR-0019**

Create `docs/adr/0019-independent-package-releases.md` with:

- **Status:** Accepted
- **Date:** 2026-07-12
- **Deciders:** Render Lab
- **Context:** The monorepo contains independently evolving packages with
  internal dependencies. Releases need reviewable semantic-version decisions,
  correct dependent bumps, and secure automation.
- **Decision:** Use independent semantic versions managed by Changesets. Use a
  `next` prerelease before `latest`. Publish from GitHub Actions with npm trusted
  publishing after the one-time package bootstrap. Before `1.0.0`, breaking
  changes increment the minor version and use a `BREAKING:` changeset summary.
- **Consequences:** Contributors add changesets to package-facing changes.
  Changesets updates internal dependents. Releases no longer require persistent
  npm write tokens. A maintainer must bootstrap new package names before OIDC
  can publish them.

Add references to the Changesets configuration, release workflow, npm trusted
publishing documentation, and pnpm workspace documentation.

- [ ] **Step 3: Index ADR-0019**

Add this row to `docs/adr/README.md`:

```markdown
| [0019](0019-independent-package-releases.md) | Packages use independent semantic versions, Changesets release pull requests, and npm trusted publishing |
```

- [ ] **Step 4: Add the changeset rule to `AGENTS.md`**

Add a release section that requires a changeset for changes to a public
package's API, behavior, dependencies, or documentation. State that private
examples and repository-only maintenance do not require a package bump. Link to
`docs/versioning-policy.md` instead of duplicating its bump rules.

- [ ] **Step 5: Document contributor releases**

Add a concise `Releasing packages` section to `README.md`:

1. Run `pnpm changeset` in a package-facing pull request.
2. Select affected packages and semantic-version bump types.
3. Merge the feature pull request.
4. Review and merge the generated release pull request.
5. Let the release workflow publish changed packages.

Add a maintainer subsection for entering and exiting prerelease mode. Link to
the Changesets and npm trusted publishing documentation with descriptive link
text. Link contributors to `docs/versioning-policy.md` for bump selection.

- [ ] **Step 6: Check Markdown style**

Check the edited Markdown against the Render style guide:

- Use title case only for each document's title.
- Use sentence case for in-page headings.
- Use ordered lists for procedures and hyphens for unordered lists.
- Avoid semicolons and unnecessary em dashes.
- Use `Git`, `GitHub`, `Node.js`, `npm`, and `pnpm` consistently.

- [ ] **Step 7: Commit the policy**

```bash
git add docs/versioning-policy.md docs/adr/0019-independent-package-releases.md docs/adr/README.md AGENTS.md README.md
git commit -m "docs: record package release policy"
```

## Task 5: Generate the initial `next` prerelease

**Files:**

- Modify: `packages/*/package.json`
- Create, then consume: `.changeset/initial-release.md`
- Create: `.changeset/pre.json`
- Create: `packages/*/CHANGELOG.md`

**Interfaces:**

- Consumes: The package metadata and Changesets configuration.
- Produces: Version `0.1.0-next.0` for every public package.

- [ ] **Step 1: Reset unpublished package versions**

Change only the 28 public `packages/*/package.json` versions from `0.1.0` to
`0.0.0`. Keep private example versions unchanged.

- [ ] **Step 2: Add the initial release changeset**

Create `.changeset/initial-release.md` with a `minor` bump for every package
listed in Task 2. Use this summary:

```markdown
Publish the initial Render Tasks package surface for prerelease validation.
```

- [ ] **Step 3: Enter prerelease mode**

Run:

```bash
pnpm pre:enter
```

Expected: Changesets creates `.changeset/pre.json` with the `next` tag.

- [ ] **Step 4: Generate prerelease versions**

Run:

```bash
pnpm version:packages
```

Expected:

- Every public package has version `0.1.0-next.0`.
- Every public package has a `CHANGELOG.md`.
- `.changeset/initial-release.md` is consumed.
- `.changeset/pre.json` remains and records prerelease state.
- Internal `workspace:*` declarations remain in source manifests.

- [ ] **Step 5: Verify the generated release**

Run:

```bash
pnpm install --frozen-lockfile
pnpm -r build
pnpm -r typecheck
pnpm -r test
pnpm pack:check
pnpm changeset status
```

Expected: Every command passes, and Changesets reports no pending changeset.

- [ ] **Step 6: Commit the prerelease state**

```bash
git add .changeset packages/*/package.json packages/*/CHANGELOG.md pnpm-lock.yaml
git commit -m "chore(release): prepare initial next prerelease"
```

## Task 6: Bootstrap npm and trusted publishing

**External configuration:**

- npm organization: `@render-lab`
- GitHub repository: `render-lab/render-tasks`
- Trusted workflow: `release.yml`
- GitHub repository variable: `NPM_PUBLISH_ENABLED`

**Interfaces:**

- Consumes: The verified `0.1.0-next.0` package state.
- Produces: Existing npm package names and OIDC trust for future publications.

- [ ] **Step 1: Confirm the release branch is clean**

Run:

```bash
git status --short
pnpm -r build
pnpm -r typecheck
pnpm -r test
pnpm pack:check
```

Expected: `git status --short` prints nothing, and every verification command
passes.

- [ ] **Step 2: Authenticate a maintainer locally**

Run:

```bash
npm login
npm whoami
```

Expected: `npm whoami` prints an npm account with publish access to
`@render-lab`.

- [ ] **Step 3: Publish the initial prerelease**

Run from the clean release commit:

```bash
pnpm release
```

Expected: Changesets publishes all 28 packages at `0.1.0-next.0` under the
`next` distribution tag. No package receives the `latest` tag.

- [ ] **Step 4: Verify npm distribution tags**

Check representative dependency roots and leaves:

```bash
npm view @render-lab/tasks-core dist-tags --json
npm view @render-lab/tasks-llm dist-tags --json
npm view @render-lab/tasks-agent dist-tags --json
npm view @render-lab/tasks-github dist-tags --json
npm view @render-lab/triggers dist-tags --json
```

Expected: Every response includes `"next": "0.1.0-next.0"` and does not include
`latest`.

- [ ] **Step 5: Configure trusted publishing for all packages**

For each package listed in Task 2, add this npm trusted publisher:

- Provider: GitHub Actions
- Organization: `render-lab`
- Repository: `render-tasks`
- Workflow filename: `release.yml`
- Allowed action: `npm publish`

Use the npm package settings or the authenticated `npm trust github` command.
Each package must point to the same workflow.

- [ ] **Step 6: Restrict token publishing**

After every trusted publisher is configured, set each package's publishing
access to require two-factor authentication and disallow tokens. Revoke any
temporary granular token used during bootstrap.

- [ ] **Step 7: Enable the release workflow**

In the GitHub repository settings:

1. Allow GitHub Actions to create and approve pull requests.
2. Create the repository variable `NPM_PUBLISH_ENABLED` with value `true`.
3. Confirm the release workflow uses GitHub-hosted runners.

## Task 7: Verify consumer installation and promote stable packages

**External verification:**

- npm package registry
- A temporary project outside this workspace

**Interfaces:**

- Consumes: Published packages under the `next` tag.
- Produces: Evidence that package entry points, declarations, internal
  dependencies, and registration behavior work outside the monorepo.

- [ ] **Step 1: Install representative prerelease packages**

Create a temporary project and run:

```bash
npm init -y
npm install @renderinc/sdk@1.0.0 \
  @render-lab/tasks-agent@next \
  @render-lab/tasks-github@next \
  @render-lab/triggers@next
```

Expected: npm resolves all direct and internal dependencies without a
`workspace:*` error.

- [ ] **Step 2: Verify root and subpath imports**

Create an ESM smoke test that imports:

```js
import "@render-lab/tasks-agent";
import "@render-lab/tasks-github";
import { githubAdapter } from "@render-lab/tasks-github/webhooks";
import { createDispatchServer } from "@render-lab/triggers";

console.log(typeof githubAdapter, typeof createDispatchServer);
```

Run the file with Node.js 24.

Expected: The process exits successfully and prints `function function`. It
must not require vendor credentials at import time.

- [ ] **Step 3: Verify declarations**

Create a minimal TypeScript file with the same imports and run:

```bash
npx tsc --noEmit --module NodeNext --moduleResolution NodeNext smoke.ts
```

Expected: TypeScript resolves root exports and webhook subpath declarations
without errors.

- [ ] **Step 4: Exit prerelease mode after validation**

Back in the repository, run:

```bash
pnpm pre:exit
pnpm version:packages
```

Expected: Changesets prepares stable `0.1.0` package versions and removes the
active prerelease state.

- [ ] **Step 5: Open and merge the stable release pull request**

Push the stable version changes through the normal pull request process. After
merge, confirm that `.github/workflows/release.yml` publishes every stable
`0.1.0` package with OIDC.

- [ ] **Step 6: Verify stable distribution tags**

Run:

```bash
npm view @render-lab/tasks-core dist-tags --json
npm view @render-lab/tasks-agent dist-tags --json
npm view @render-lab/triggers dist-tags --json
```

Expected: Each response includes `"latest": "0.1.0"`. The `next` tag can remain
on `0.1.0-next.0` until the next prerelease cycle or be removed by a maintainer.

## Final verification

Run from a clean checkout:

```bash
pnpm install --frozen-lockfile
pnpm -r build
pnpm -r typecheck
pnpm -r test
pnpm pack:check
pnpm changeset status
git status --short
```

Expected:

- Every build, type-check, test, and package dry run passes.
- Changesets reports no unexpected pending release.
- `git status --short` prints nothing.
- npm lists stable `0.1.0` releases under `latest`.
- Future package-facing pull requests include reviewed changesets.
