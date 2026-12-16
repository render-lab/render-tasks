# Publishing Packages

This guide covers npm publication for packages in this monorepo. Packages publish
from GitHub Actions through npm Trusted Publishing. The release workflow does not
use an npm access token.

For package implementation requirements, see
[Build a Task Pack](build-a-task-pack.md).

## Prerequisites

Before publishing, confirm:

- The package exists under `packages/` and is not marked `private`.
- The package name uses the `@render-lab` scope.
- The package version has not already been published.
- `.github/workflows/publish.yml` includes the package in its input options.
- The GitHub `npm-publish` environment exists.
- The npm package trusts `render-lab/render-tasks` and `publish.yml`.

Local Trusted Publisher administration requires npm 11.10 or later. npm 12
requires Node.js 24.15 or later.

```bash
node --version
npm --version
npm trust --help
```

## Publishing a new version

Use this flow for a package that already exists on npm and has Trusted Publishing
configured:

1. Update the version in the package's `package.json`.
2. Run the repository checks:

   ```bash
   pnpm -r build
   pnpm -r test
   ```

   The build regenerates the website catalog with the current package versions.

3. Commit the package version and generated catalog changes.
4. Open a pull request and merge it into `main` after the required checks pass.
5. Open the **Publish npm package** workflow in GitHub Actions.
6. Select the package and run the workflow.
7. Approve the `npm-publish` environment deployment if GitHub requests approval.
8. Verify the published version:

   ```bash
   npm view @render-lab/tasks-<name> version
   ```

The workflow installs dependencies, builds every workspace, runs the test suite,
and publishes only the selected package. npm exchanges the GitHub Actions OIDC
identity for a short-lived publishing credential.

Do not add `NPM_TOKEN` or `NODE_AUTH_TOKEN` to the workflow.

## Bootstrapping a new package

A new package name has no Trusted Publisher, so the first release needs one
manual step that later releases do not.

In practice a Trusted Publisher has been configured for a name with no published
versions (`@render-lab/test-utils`, before its first release), so the ordering
below is more cautious than npm strictly requires. Try step 7 before step 6: if
`npm trust github` succeeds, the GitHub Actions flow can publish the first
version too and no local publish is needed. Fall back to publishing locally only
if npm rejects configuring trust for a name that does not yet exist.

1. Complete the implementation and verification steps in
   [Build a Task Pack](build-a-task-pack.md).
2. Add the package name to the `package` options in
   `.github/workflows/publish.yml`.
3. Confirm the initial version and public package metadata in `package.json`.
4. Open a pull request for the package and workflow changes. Merge it into
   `main` after the required checks pass.
5. Authenticate interactively with npm:

   ```bash
   npm login
   npm whoami
   ```

6. Build, test, and publish the initial version:

   ```bash
   pnpm -r build
   pnpm -r test
   pnpm --filter @render-lab/tasks-<name> publish --access public --no-git-checks
   ```

7. Configure the package's Trusted Publisher:

   ```bash
   npm trust github @render-lab/tasks-<name> \
     --repo render-lab/render-tasks \
     --file publish.yml \
     --env npm-publish \
     --allow-publish \
     --yes
   ```

8. Verify the configuration:

   ```bash
   npm trust list @render-lab/tasks-<name>
   ```

9. Use the GitHub Actions flow for every later version.

## Publishing a wave

A coordinated change across packages (an SDK bump, for example) means one
dispatch and one environment approval per package. `scripts/publish-all.mjs`
does both:

```bash
node scripts/publish-all.mjs --dry-run   # print the plan, publish nothing
node scripts/publish-all.mjs             # publish everything not already up to date
```

It publishes in dependency order, because intra-repo dependencies are pinned to
exact versions: a dependent published before its dependency leaves `npm install`
broken until the dependency lands. Packages within a dependency level publish
concurrently (`--concurrency=`, default 6), each level waits for the one before
it, and every package is verified as fetchable from npm before the run moves on.

Already-published versions are skipped, so a failed wave is resumable by
re-running it, or with `--from=<package>`.

A green workflow run is not proof a version is installable. Check the registry
with `--prefer-online`; both the npm cache and the registry packument are cached,
so a version published seconds ago can read as missing.

Use the actual package name for packages that do not follow the
`@render-lab/tasks-<name>` pattern, such as `@render-lab/media-contract` and
`@render-lab/triggers`.

## Configuring existing packages in bulk

Use this command when existing npm packages need to trust the release workflow:

```bash
npm login

pnpm --workspace-concurrency=1 --filter './packages/*' -r exec sh -c '
  npm trust github "$PNPM_PACKAGE_NAME" \
    --repo render-lab/render-tasks \
    --file publish.yml \
    --env npm-publish \
    --allow-publish \
    --yes
'
```

The concurrency limit runs the packages one at a time, so npm's login and two-factor
prompts never overlap.

## Running the workflow from the GitHub CLI

You can start a publication without opening GitHub:

```bash
gh workflow run publish.yml \
  --ref main \
  --field package=@render-lab/tasks-<name>
```

List recent runs and watch the selected run:

```bash
gh run list --workflow publish.yml --limit 5
gh run watch <run-id>
```

A protected `npm-publish` environment can still require approval in GitHub.

## Troubleshooting

### `Unknown command: "trust"`

Install npm 11.10 or later. If `npm@latest` requires a newer Node.js release,
update Node.js first or install the current npm 11 release:

```bash
npm install --global npm@11
hash -r
```

### `EBADENGINE` while updating npm

The selected npm release does not support the installed Node.js version. Update
Node.js 24 with `nvm`, then retry:

```bash
nvm install 24
nvm use 24
nvm alias default 24
npm install --global npm@latest
hash -r
```

### Trusted Publishing rejects the workflow

Confirm that the package's trust configuration matches these values exactly:

- GitHub organization: `render-lab`
- GitHub repository: `render-tasks`
- Workflow filename: `publish.yml`
- GitHub environment: `npm-publish`
- Allowed action: `npm publish`

The workflow must run on a GitHub-hosted runner and grant `id-token: write`.
See the npm [Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)
documentation for platform requirements.

### The version already exists

npm package versions are immutable. Increment the package version, commit the
change, and run the workflow again.
