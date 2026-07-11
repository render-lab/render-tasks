# @render-lab/tasks-gitlab

Durable GitLab tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  listMergeRequests,
  mergeWhenGreen,
  createIssue,
  comment,
  createMergeRequest,
  getMergeRequest,
  triggerPipeline,
  getPipelineStatus,
  getIssue,
  closeIssue,
} from "@render-lab/tasks-gitlab";
```

| Task                        | Input                                                       | Output              |
| --------------------------- | ---------------------------------------------------------- | ------------------- |
| `gitlab.listMergeRequests`  | `{ project, state?, limit? }`                              | `MergeRequest[]`    |
| `gitlab.mergeWhenGreen`     | `{ project, iid }`                                         | `MergeResult`       |
| `gitlab.createMergeRequest` | `{ project, sourceBranch, targetBranch, title, description? }` | `MergeRequest`   |
| `gitlab.getMergeRequest`    | `{ project, iid }`                                         | `MergeRequest`      |
| `gitlab.createIssue`        | `{ project, title, description?, labels? }`                | `CreateIssueResult` |
| `gitlab.getIssue`           | `{ project, iid }`                                         | `Issue`             |
| `gitlab.closeIssue`         | `{ project, iid }`                                         | `CloseIssueResult`  |
| `gitlab.comment`            | `{ project, iid, body, kind? }`                            | `CommentResult`     |
| `gitlab.triggerPipeline`    | `{ project, ref }`                                         | `Pipeline`          |
| `gitlab.getPipelineStatus`  | `{ project, id }`                                          | `Pipeline`          |

`project` is a URL-encoded `group/name` slug or a numeric project id. All tasks return JSON-serializable DTOs (`MergeRequest`, `MergeResult`, `CreateIssueResult`, `Issue`, `CloseIssueResult`, `CommentResult`, `Pipeline`) — never raw GitLab API responses. The default port is `fetch`-backed against the GitLab REST API at `${GITLAB_URL}/api/v4`, authenticated with the `PRIVATE-TOKEN` header.

`gitlab.mergeWhenGreen` is a poll-with-retry writer: it reads the MR's pipeline state and, while pending, throws so the durable retry re-runs it until checks resolve. A green pipeline merges; a failing pipeline throws a distinct error so a human is alerted rather than the MR silently merging.

## Install

```bash
pnpm add @render-lab/tasks-gitlab @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The package has no vendor dependency — it uses the global `fetch`.

## Environment contract

Credentials are read **lazily at the first API call**, never at import (ADR-0007), so importing the package for one task never requires another's secret.

| Variable       | Required                 | Purpose                                                         |
| -------------- | ------------------------ | -------------------------------------------------------------- |
| `GITLAB_TOKEN` | yes                      | Personal/project access token, sent as the `PRIVATE-TOKEN` header. |
| `GITLAB_URL`   | no (default `https://gitlab.com`) | Base URL for self-managed GitLab (e.g. `https://gitlab.example.com`). |

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `GitLabPort` interface, so they unit-test without touching the network:

```ts
import { mergeWhenGreenImpl, type GitLabPort } from "@render-lab/tasks-gitlab";

const gitlab: Partial<GitLabPort> = {
  getMrChecksState: async () => "green",
  mergeMr: async () => ({ iid: 7, merged: true, state: "merged" }),
};
await mergeWhenGreenImpl({ project: "acme/app", iid: 7 }, { gitlab } as any);
```

Run the tests with `pnpm -C packages/tasks-gitlab test`.
