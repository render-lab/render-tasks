# Keep TypeScript and Python task packs compatible

Use one feature or bug issue with linked implementation PRs. A change can start in
either language. Check the task name, JSON fields, defaults, error behavior, retry
settings, credentials, and dependency changes in both implementations. Keep
language-specific APIs idiomatic and record intentional differences.

## Read the drift report

Every TypeScript PR and merge to main runs the cross-language workflow. Its summary
and `cross-language-drift` artifact list changes since each package's recorded
Python baseline. Shared core, media, trigger, and test-utility dependencies are
followed transitively. Lockfile and workspace configuration changes flag all packs.
README-only changes are excluded. The summary counts packages by category. The
JSON report keeps the original file list and adds a `changes` map for each package.
A manifest can change both metadata and dependencies. Entry points, other unknown
manifest keys and workspace settings count as configuration. Test helpers and
test files appear under tests. Source includes comments, so inspect the diff
before deciding a port is needed. All categories still count for `--fail-on-drift`.

Run the same check locally from this repository:

```sh
python3 scripts/cross_language.py report
```

Read `drift-report/report.md` or `report.json`. Use `--fail-on-drift` when a release
must have no unreviewed changes. The ordinary CI report is informational; the
shared contract tests are required parts of each repository's normal test suite.
A missing baseline commit is an error. Fetch that exact commit from origin before
rerunning; do not replace it with main to silence the error.

The report knows only the Python commit in `contracts/python-baseline.json`.
It does not query the current Python branch or claim that every source change
alters behavior. Link a porting issue or explain why no Python change is needed.

## Compare the installed registries

After building the TypeScript workspace and running `uv sync --all-packages --locked` in the Python checkout, run:

```sh
node scripts/compare-registries.mjs ../render-tasks-python
```

The check compares each registered name, retry count, and active backoff settings. A missing task or different policy fails the command. Vendor behavior still needs its own contract tests.

## Change a shared contract

Slack is the first pack using this process. `contracts/slack.json` contains cases
for all ten tasks, including successful requests, pending polls, console/webhook
routing, empty blocks, API errors, and HTTP failures. Fake transports prevent real
Slack calls. These tests do not establish live Slack API compatibility.

1. Update the fixture for the intended behavior and review its expected results.
2. Run `pnpm --filter @render-lab/tasks-slack test` against the TypeScript change.
3. Commit the TypeScript fixture and implementation. Copy the exact fixture bytes
   into the Python repository's `contracts/slack.json`.
4. Update Python and run its `tests/test_slack_shared_contract.py`, then its full
   required checks. Fix or document differences; do not regenerate expectations
   merely to make a failure disappear.
5. In the Slack entry of Python's `parity.json`, record the checked TypeScript
   commit as `typescriptCommit` and the fixture path/hash as `sharedContract`.
   Commit those together with the Python change.

Notion follows the same process with `contracts/notion.json` and
`tests/test_notion_shared_contract.py`. Its shared cases cover nested and paginated
reads, depth limits, Markdown writes and relation IDs. Run
`pnpm --filter @render-lab/tasks-notion test` for the TypeScript side.

Use the same pattern for the next pack. The existing batch fixtures remain useful
historical evidence until that pack has a shared runner in both repos.

## Import the reviewed baseline

After the Python PR merges, use clean checkouts containing the referenced commits:

```sh
python3 scripts/cross_language.py sync-baseline --python-repo ../render-tasks-python
python3 scripts/cross_language.py report
```

The sync reads committed `parity.json` from the supplied Python checkout's HEAD,
checks package identities, and verifies each shared contract's hash and exact
bytes at its recorded TypeScript commit. It then writes the baseline snapshot.
Uncommitted Python files are excluded. Commit the snapshot in a small follow-up PR.
Never advance a package baseline merely because its version number changed.

## Releases and docs

npm and PyPI versions remain independent. Publish tested artifacts in dependency
order and refresh the website's PyPI snapshot after a successful release, using
the contributor guide's `sync:python` command. Track live vendor verification
separately. Cross-repo issue creation, paired release automation, and automatic
website refreshes are not part of this first iteration.

## Maintaining public verification labels

Update the evidence in `verification.json` and run `pnpm -C website verification:readmes` to refresh the generated sections of the root and package READMEs. CI checks the committed output. Keep the two marker comments intact when editing the surrounding text.

Each repository reports its own language. The website combines both and requires hosted live evidence for every operation in both languages before featuring a pack. A simulated response never counts as a live check. Results describe the runs on record and may predate an installed version.

Keep `docs/operation-warnings.json` identical in both repositories. Use registered task names and describe what to confirm before a consequential operation. When adding a pack, include a warnings list, which can be empty after review. Use the optional note for connection limits that apply to the whole pack. Refresh both READMEs and compare the files before merging. Existing registry descriptions change on the next package release.
