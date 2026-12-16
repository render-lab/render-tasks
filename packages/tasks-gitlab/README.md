# @render-lab/tasks-gitlab

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 10 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/gitlab/#verification)

**Before running these operations**

- `gitlab.mergeWhenGreen`, `gitlab.triggerPipeline` — A merge or pipeline can deploy code. Check the project and target ref in a test environment.
- `gitlab.comment`, `gitlab.createIssue`, `gitlab.createMergeRequest` — Check project visibility and mentions before posting. Use a test project to avoid notifying real collaborators.
<!-- verification:end -->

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

## Webhook adapter

Use `@render-lab/tasks-gitlab/webhooks` from a trigger web service to verify GitLab webhooks and map verified events to Workflow task runs:

```ts
import { gitlabAdapter } from "@render-lab/tasks-gitlab/webhooks";
import { serveDispatchServer } from "@render-lab/triggers";

serveDispatchServer({
  webhooks: {
    gitlab: gitlabAdapter({
      onEvent: ({ event, payload }) => {
        if (event !== "Merge Request Hook") return null;
        if (payload.object_kind !== "merge_request") return null;
        return { task: "gitlab.mergeWhenGreen", args: [payload] };
      },
    }),
  },
});
```

GitLab authenticates a webhook with a **plaintext secret token** in the `X-Gitlab-Token` header (not an HMAC over the body), which the adapter compares to the configured secret in constant time. The `/webhooks` subpath does not import the package root, register `gitlab.*` tasks, or read credentials at import time. Keep provider event mapping in the trigger service because task names are workflow-specific.

## Install

```bash
pnpm add @render-lab/tasks-gitlab @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The package has no vendor dependency — it uses the global `fetch`.
If you use the webhook adapter in a trigger web service, also install `@render-lab/triggers`.

## Environment contract

Credentials are read **lazily at the first API call**, never at import (ADR-0007), so importing the package for one task never requires another's secret.

| Variable       | Required                 | Purpose                                                         |
| -------------- | ------------------------ | -------------------------------------------------------------- |
| `GITLAB_TOKEN` | yes                      | Personal/project access token, sent as the `PRIVATE-TOKEN` header. |
| `GITLAB_URL`   | no (default `https://gitlab.com`) | Base URL for self-managed GitLab (e.g. `https://gitlab.example.com`). |
| `GITLAB_WEBHOOK_SECRET` | for the GitLab webhook adapter | Plaintext secret token used by `@render-lab/tasks-gitlab/webhooks` to verify `X-Gitlab-Token` before dispatch. This belongs on the trigger web service, not the Workflow service. |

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
