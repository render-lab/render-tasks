# Contributing to task packs

These instructions cover the TypeScript repository. For Python, read the
[sister repo’s contributor guide](https://github.com/render-lab/render-tasks-python/blob/main/AGENTS.md).

Copy the pack that most resembles what you are adding: `tasks-slack` for a `fetch`-based
vendor, `tasks-github` for an SDK-backed one, `tasks-llm` for one of the few approved
capability packs. One task per file, and vendor SDK objects stay behind the
implementation boundary.

## Decide the shape first

Default to one pack per product. Capability packs, where several drivers sit behind one
surface, are a closed list of commodities. Use a vendor pack for a distinct product
and a capability pack for interchangeable providers.

Then settle four things before writing a task:

1. The package namespace, one per pack.
2. JSON-serializable input and output types.
3. Which vendor failures are worth retrying, and which are permanent.
4. The environment variables, and what happens when they are missing.

## Required exports

Each operation exports a wrapped task and the raw implementation behind it. The
implementation takes the run context first, then the input, then injected dependencies
that default to the real ones:

```ts
export async function createThingImpl(
  ctx: TaskContext,
  input: CreateThingInput,
  deps: ThingDeps = defaultDeps,
): Promise<CreateThingResult> {
  return deps.client.create(input);
}

export const createThing = task(
  { name: "vendor.createThing", retry: VENDOR_RETRY },
  createThingImpl,
);
```

A leaf task ignores `ctx`, but it stays in the signature: it is how the implementation
would dispatch a chained run if it ever needed one.

## Before opening a pull request

1. Export every new task from the package index. An unexported task never registers.
2. Add hermetic tests that inject fakes at the vendor port.
3. Document the install step, the task table, the environment contract, and the retry
   behavior in the package README.
4. Run `pnpm -r build && pnpm -r test`.
5. Record a successful service check in `verification.json` and describe the run in
   `docs/verification-tracker.md`. Python checks live in `parity.json`. Use
   `hosted-fixture` for hosted simulations. See [verification levels](https://render-tasks-website.onrender.com/status/#verification).

Read [Build a Task Pack](build-a-task-pack.md)
for the full walkthrough, including webhook adapters and the gotchas that break
registration.

## Keep the website current

`pnpm website:build` regenerates the TypeScript reference from package exports,
implementation signatures, and task comments. Edit those sources to fix generated
reference text; package summaries live in `website/src/data/packageDescriptions.ts`.

The website pins its tested SDK versions in `website/src/lib/sdk.ts`. Check the
quickstarts and example dependencies against the published packs before changing
those pins.

After a Python release or a verification change, refresh the PyPI snapshot from
a specific Python commit. The sync uses Python 3.12+ to read the registered
task annotations without importing the packs. It checks export names against
`parity.json`. Use a local checkout while the repository requires organization access.

```sh
pnpm --filter @render-lab/website sync:python --ref FULL_PYTHON_COMMIT_SHA --repo /path/to/render-tasks-python
pnpm website:test
```

The refresh checks all package names against PyPI and writes the snapshot only
when every lookup succeeds. Normal site builds use that snapshot without network
access. Review its version changes and verification date before committing.

For features that affect both languages, follow the
[cross-language synchronization process](cross-language-sync.md).
The PR template tracks the sister-repo work, shared fixtures, and verified baselines.
