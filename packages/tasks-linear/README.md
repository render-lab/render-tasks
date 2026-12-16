# @render-lab/tasks-linear

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 12 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/linear/#verification)

**Before running these operations**

- `linear.commentOnIssue`, `linear.assignIssue`, `linear.moveIssue`, `linear.setPriority` — Changes may notify teammates or start automations. Confirm the workspace and issue ID first.
<!-- verification:end -->

Durable Linear tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  createIssue,
  moveIssue,
  commentOnIssue,
  listCycleIssues,
  linkPR,
  getIssue,
  searchIssues,
  assignIssue,
  setPriority,
  addLabel,
  listTeams,
  createProject,
} from "@render-lab/tasks-linear";
```

| Task                     | Input                                                          | Output          |
| ------------------------ | ------------------------------------------------------------- | --------------- |
| `linear.createIssue`     | `{ teamId, title, description?, assigneeId?, labelIds?, priority?, projectId?, stateId? }` | `IssueRef`      |
| `linear.moveIssue`       | `{ issueId, stateId }`                                         | `IssueRef`      |
| `linear.commentOnIssue`  | `{ issueId, body }`                                            | `CommentResult` |
| `linear.listCycleIssues` | `{ teamId, cycleId?, limit? }`                                 | `IssueRef[]`    |
| `linear.linkPR`          | `{ issueId, prUrl, title? }`                                   | `LinkPRResult`  |
| `linear.getIssue`        | `{ id }` (id or identifier, e.g. `ENG-123`)                   | `IssueDetail`   |
| `linear.searchIssues`    | `{ query?, teamId?, state?, assigneeId?, limit? }`            | `IssueDetail[]` |
| `linear.assignIssue`     | `{ issueId, assigneeId }`                                      | `IssueDetail`   |
| `linear.setPriority`     | `{ issueId, priority }` (0 none … 4 low)                      | `IssueDetail`   |
| `linear.addLabel`        | `{ issueId, labelId }`                                         | `IssueDetail`   |
| `linear.listTeams`       | `{ limit? }`                                                   | `TeamRef[]`     |
| `linear.createProject`   | `{ name, teamIds, description? }`                              | `ProjectRef`    |

`listCycleIssues` targets the team's **active cycle** when `cycleId` is omitted. `searchIssues` is handy for **dedupe-before-create**, and `listTeams` for discovering a `teamId`. `addLabel` **merges** with the issue's existing labels rather than replacing them. All tasks return JSON-serializable DTOs (`IssueRef`, `IssueDetail`, `CommentResult`, `LinkPRResult`, `TeamRef`, `ProjectRef`) — never raw `@linear/sdk` objects.

## Webhook adapter

Use `@render-lab/tasks-linear/webhooks` from a trigger web service to verify Linear webhooks and map verified events to Workflow task runs:

```ts
import { linearAdapter } from "@render-lab/tasks-linear/webhooks";
import { serveDispatchServer } from "@render-lab/triggers";

serveDispatchServer({
  webhooks: {
    linear: linearAdapter({
      onEvent: ({ type, action, payload }) => {
        if (type !== "Issue" || action !== "create") return null;
        return { task: "linear.onIssueCreated", args: [{ data: payload.data }] };
      },
    }),
  },
});
```

The adapter verifies the `linear-signature` header — HMAC-SHA256(secret, rawBody) as a hex digest — in constant time before dispatch. The `/webhooks` subpath does not import the package root, register `linear.*` tasks, construct the Linear client, or read credentials at import time. Keep provider event mapping in the trigger service because task names are workflow-specific.

## Install

```bash
pnpm add @render-lab/tasks-linear @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency; `@linear/sdk` is a regular dependency encapsulated inside the tasks.
If you use the webhook adapter in a trigger web service, also install `@render-lab/triggers`.

## Environment contract

| Variable         | Required | Purpose                                                                            |
| ---------------- | -------- | --------------------------------------------------------------------------------- |
| `LINEAR_API_KEY` | yes      | Linear API key. Read **lazily at the first API call**, never at import (ADR-0007). |
| `LINEAR_WEBHOOK_SECRET` | for the Linear webhook adapter | HMAC secret used by `@render-lab/tasks-linear/webhooks` to verify the `linear-signature` header before dispatch. This belongs on the trigger web service, not the Workflow service. |

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `LinearPort` interface, so they unit-test without touching the network:

```ts
import { createIssueImpl, type LinearPort } from "@render-lab/tasks-linear";

const linear: Partial<LinearPort> = {
  createIssue: async () => ({
    id: "iss_1",
    identifier: "ENG-1",
    url: "https://linear.app/x/ENG-1",
    title: "Boom",
  }),
};
await createIssueImpl({ teamId: "team_1", title: "Boom" }, { linear } as any);
```

Run the tests with `pnpm -C packages/tasks-linear test`.
