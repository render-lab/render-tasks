# @render-lab/tasks-sentry

Durable Sentry tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  listNewErrors,
  getIssue,
  resolveIssue,
  assignIssue,
  getLatestEvent,
  ignoreIssue,
  addComment,
  listEvents,
  listProjects,
} from "@render-lab/tasks-sentry";
```

| Task                   | Input                          | Output           |
| ---------------------- | ------------------------------ | ---------------- |
| `sentry.listNewErrors` | `{ project, query?, limit? }`  | `SentryIssue[]`  |
| `sentry.getIssue`      | `{ issueId }`                  | `SentryIssue`    |
| `sentry.resolveIssue`  | `{ issueId }`                  | `ResolveResult`  |
| `sentry.assignIssue`   | `{ issueId, assignee }`        | `AssignResult`   |
| `sentry.getLatestEvent`| `{ issueId }`                  | `SentryEvent`    |
| `sentry.ignoreIssue`   | `{ issueId }`                  | `SentryIssue`    |
| `sentry.addComment`    | `{ issueId, text }`            | `CommentResult`  |
| `sentry.listEvents`    | `{ issueId, limit? }`          | `SentryEvent[]`  |
| `sentry.listProjects`  | `{}`                           | `SentryProject[]`|

All tasks return JSON-serializable DTOs (`SentryIssue`, `SentryEvent`, `SentryProject`, `ResolveResult`, `AssignResult`, `CommentResult`) — never raw Sentry API responses. `sentry.getLatestEvent` / `sentry.listEvents` flatten the exception stacktrace and tags into a summary usable for LLM triage. The default port is `fetch`-backed against the Sentry REST API at `https://<host>/api/0`, authenticated with `Authorization: Bearer $SENTRY_AUTH_TOKEN`.

## Install

```bash
pnpm add @render-lab/tasks-sentry @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The package has no vendor dependency — it uses the global `fetch`.

## Environment contract

Credentials are read **lazily at the first API call**, never at import (ADR-0007), so importing the package for one task never requires another's secret.

| Variable            | Required                       | Purpose                                                        |
| ------------------- | ------------------------------ | ------------------------------------------------------------- |
| `SENTRY_AUTH_TOKEN` | yes                            | Sentry auth token, sent as `Authorization: Bearer …`.        |
| `SENTRY_ORG`        | yes (for `listNewErrors`, `listProjects`) | Organization slug used in the project/issues endpoints. |
| `SENTRY_HOST`       | no (default `sentry.io`)       | API host for self-hosted / regional Sentry (e.g. `us.sentry.io`). |

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `SentryPort` interface, so they unit-test without touching the network:

```ts
import { listNewErrorsImpl, type SentryPort } from "@render-lab/tasks-sentry";

const sentry: Partial<SentryPort> = {
  listIssues: async () => [
    {
      id: "1234",
      shortId: "BACKEND-1A",
      title: "TypeError",
      culprit: "app/handler",
      level: "error",
      count: 42,
      permalink: "https://sentry.io/…/1234/",
      firstSeen: "2026-07-01T00:00:00Z",
      lastSeen: "2026-07-08T00:00:00Z",
      status: "unresolved",
    },
  ],
};
await listNewErrorsImpl(
  { project: "backend", query: "is:unresolved", limit: 25 },
  { sentry } as any,
);
```

Run the tests with `pnpm -C packages/tasks-sentry test`.
