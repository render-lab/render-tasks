# @render-lab/tasks-github

Durable GitHub tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  listNewIssues,
  applyLabels,
  openPR,
  reviewPR,
  mergeWhenGreen,
  dispatchWorkflow,
  searchCode,
} from "@render-lab/tasks-github";
```

| Task                     | Input                                              | Output              |
| ------------------------ | -------------------------------------------------- | ------------------- |
| `github.listNewIssues`   | `{ repo, sinceISO?, limit? }`                      | `IssueDTO[]`        |
| `github.applyLabels`     | `{ repo, issueNumber, labels }`                    | `{ issueNumber, labels }` |
| `github.openPR`          | `{ repo, title, head, base, body?, draft? }`       | `PullRequestDTO`    |
| `github.reviewPR`        | `{ repo, number, event, body? }`                   | `ReviewResult`      |
| `github.mergeWhenGreen`  | `{ repo, number, method? }`                        | `MergeResult`       |
| `github.dispatchWorkflow`| `{ repo, workflowId, ref, inputs? }`               | `DispatchResult`    |
| `github.searchCode`      | `{ query, limit? }`                                | `CodeHitDTO[]`      |

`repo` is `"owner/name"`. `listNewIssues` returns open issues, newest first, with pull requests filtered out. `applyLabels` is a **pure writer** — dry-run behavior belongs in the caller, not this task, so it never silently no-ops on other consumers.

`mergeWhenGreen` is a **durable wait**: SDK 0.6.0 has no native await primitive, so it polls PR check state via throw-to-retry — it throws (`checks pending`) while checks run, which the baked-in `GITHUB_RETRY` re-runs until they resolve. Green → it merges; failing → it throws `checks failing` so a human is alerted instead of the PR silently merging.

## Install

```bash
pnpm add @render-lab/tasks-github @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency; `@octokit/rest` is a regular dependency encapsulated inside the tasks.

## Environment contract

| Variable       | Required                              | Purpose                                                             |
| -------------- | ------------------------------------- | ------------------------------------------------------------------- |
| `GITHUB_TOKEN` | for writes and higher read rate limits | GitHub token, read lazily at first API call. Reads (`listNewIssues`, `searchCode` on public repos) work unauthenticated (rate-limited); the write tasks (`applyLabels`, `openPR`, `reviewPR`, `mergeWhenGreen`, `dispatchWorkflow`) require a token with the matching scopes (`issues`/`pull_requests`/`actions: write`). |

## Extending & testing

Both operations export the wrapped task and its raw `*Impl`. The impls depend on a small `GitHubPort` interface, so they unit-test without touching the network:

```ts
import { listNewIssuesImpl, type GitHubPort } from "@render-lab/tasks-github";

const github: GitHubPort = {
  listIssues: async () => [/* IssueDTO[] */],
  addLabels: async () => {},
};
await listNewIssuesImpl({ repo: "owner/name" }, { github });
```

Run the tests with `pnpm -C packages/tasks-github test`.
