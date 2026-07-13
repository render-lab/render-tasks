# guarded-release-response

A demo Render Workflow that composes four app-operations packs into one durable
release guard:

- **[`@render-lab/tasks-datadog`](../../packages/tasks-datadog)** — read a monitor, open an incident, wait for recovery.
- **[`@render-lab/tasks-posthog`](../../packages/tasks-posthog)** — run and await an async product-analytics query.
- **[`@render-lab/tasks-workos`](../../packages/tasks-workos)** — read a page of directory/audit events for context.
- **[`@render-lab/tasks-launchdarkly`](../../packages/tasks-launchdarkly)** — request, await, and apply a human-approved flag change.

The workflow task is `release.guardAndRespond`.

## What it does

1. Concurrently reads the Datadog monitor, starts the PostHog query, and reads
   one WorkOS event page — three independent reads/triggers.
2. Awaits the async PostHog query by its returned `queryId`.
3. **Healthy monitor (`OK`)** — returns immediately with `action: "none"` and no
   writes.
4. **Alert branch** — otherwise:
   - Opens **one** Datadog incident summarizing the monitor state, bounded
     PostHog query metadata (query ID and byte count, never the result body), and
     the WorkOS event count.
   - Opens a LaunchDarkly approval request holding **exactly one** `turnFlagOff`
     instruction (plus optional notify members).
   - **Waits for a human** to approve the request. A pending review re-polls; a
     declined or failed review is a distinct terminal error raised before any
     change is applied.
   - Applies the approved change, then waits for the Datadog monitor to return to
     `OK`.
5. Returns only IDs, counts, states, and booleans — never a vendor object or a
   query body — so the result stays far under the 4 MB Workflows payload cap.

```ts
export interface GuardedReleaseResult {
  action: "none" | "flag-disabled";
  monitorState: string;
  queryId: string;
  affectedEventCount: number;
  incidentId: string | null;
  approvalRequestId: string | null;
  recovered: boolean;
}
```

## Human approval and polling boundaries

The guard never disables a flag on its own. It opens a LaunchDarkly approval
request and blocks on `launchdarkly.awaitApproval`, which polls on a fixed
interval (poll-by-throwing under a durable await-retry). Only after a human
approves does it apply the change and then wait, again by fixed-interval
polling, for `datadog.awaitMonitorRecovery` to see the monitor return to `OK`.
Each poll is one observable durable run.

## Non-idempotent, zero-retry writes

Three steps create external work that a blind retry could duplicate, so their
wrapped tasks run with **zero retries** (resume by reading state, not retrying):

- `datadog.createIncident` — a retry would open a second incident.
- `launchdarkly.createApprovalRequest` — a retry would open a duplicate request.
- `launchdarkly.applyApprovalRequest` — apply has no recoverable operation
  identity.

Reads, the convergent flag updates, and normalized terminal cancels/revokes in
the underlying packs retry transiently; the durable task retry is the single
source of truth (vendor SDK retries are off).

## Durable sub-tasks

In production, each composed operation invokes the package's **wrapped** durable
task, so every step is a durable sub-task carrying its own retry policy and
appears as its own run. Tier 1 tests instead inject fake operations bound to fake
vendor ports through the `GuardedReleaseDeps` seam, exercising the full branch
logic with no secrets and no network.

## Required vendor permissions

| Vendor | Needs |
| --- | --- |
| Datadog | API + application keys with monitor read, incident write, and event read. |
| PostHog | Personal API key able to run and read async queries for the project. |
| WorkOS | API key able to read the Events API. |
| LaunchDarkly | Access token with flag + approval permissions. Approvals require a LaunchDarkly **Enterprise** plan. |

## Environment

Copy `.env.example` and fill in values. `POSTHOG_RELEASE_QUERY` must be a JSON
object (a PostHog query DTO). Provide **either** `WORKOS_RANGE_START` or a WorkOS
cursor, never both. Per-run input to `release.guardAndRespond` overrides the
environment.

## Local commands

```bash
pnpm -C examples/guarded-release-response build       # tsc
pnpm -C examples/guarded-release-response test        # Tier 1 hermetic branch tests
pnpm -C examples/guarded-release-response typecheck   # tsc --noEmit

# Run against the Render dev task server (build the packs first):
render workflows dev -- pnpm -C examples/guarded-release-response dev
render workflows start release.guardAndRespond --local --input='[{}]'

# Dispatch on a schedule from a separate Render cron job:
pnpm -C examples/guarded-release-response trigger:cron
```

## Live test scope

`test/pipeline.live.test.ts` is opt-in (`RUN_LIVE=1`) and **read-only**: it reads
the configured Datadog monitor and one WorkOS event page to confirm credentials
and reachability. It creates no incidents, approvals, exports, or annotations.

## Verification

The hermetic branch tests prove the composition logic; passing them is **not**
end-to-end verification. Only a successful real vendor run (the opt-in live test,
or a real dispatch) establishes E2E, tracked in
[`docs/verification-tracker.md`](../../docs/verification-tracker.md).
