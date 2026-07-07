# @render-lab/tasks-github

Durable GitHub tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import { listNewIssues, applyLabels } from "@render-lab/tasks-github";
```

| Task                   | Input                                    | Output                          |
| ---------------------- | ---------------------------------------- | ------------------------------- |
| `github.listNewIssues` | `{ repo, sinceISO?, limit? }`            | `IssueDTO[]`                    |
| `github.applyLabels`   | `{ repo, issueNumber, labels }`          | `{ issueNumber, labels }`       |

`repo` is `"owner/name"`. `listNewIssues` returns open issues, newest first, with pull requests filtered out. `applyLabels` is a **pure writer** — dry-run behavior belongs in the caller, not this task, so it never silently no-ops on other consumers.

## Install

```bash
pnpm add @render-lab/tasks-github @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency; `@octokit/rest` is a regular dependency encapsulated inside the tasks.

## Environment contract

| Variable       | Required                              | Purpose                                                             |
| -------------- | ------------------------------------- | ------------------------------------------------------------------- |
| `GITHUB_TOKEN` | for writes and higher read rate limits | GitHub token. Reads on public repos work unauthenticated (rate-limited); `applyLabels` needs a token with `issues: write`. |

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
