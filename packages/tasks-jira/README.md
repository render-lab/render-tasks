# @render-lab/tasks-jira

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 10 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/jira/#verification)

**Before running these operations**

- `jira.addAttachment`, `jira.comment`, `jira.transition`, `jira.updateIssue` — Issue updates may notify watchers or expose attachments. Use a test project and check visibility.
<!-- verification:end -->

Durable Jira tasks for [Render Workflows](https://render.com/docs/workflows), backed by the Jira Cloud REST v3 API.

```ts
import { createIssue } from "@render-lab/tasks-jira";
```

| Task                  | Input                                                        | Output                                          |
| --------------------- | ------------------------------------------------------------ | ----------------------------------------------- |
| `jira.createIssue`    | `{ projectKey, summary, description?, issueType?, labels? }`  | `{ id, key, url }`                              |
| `jira.getIssue`       | `{ issueKey }`                                                | `JiraIssueDetail` (`{ key, summary, status, assignee, issueType, url }`) |
| `jira.updateIssue`    | `{ issueKey, fields }`                                        | `{ key, updated: true }`                       |
| `jira.assignIssue`    | `{ issueKey, accountId }`                                     | `{ key, assigned: true }`                      |
| `jira.transition`     | `{ issueKey, to }`                                            | `{ issueKey, to }`                             |
| `jira.listTransitions`| `{ issueKey }`                                                | `JiraTransition[]` (`{ id, name, toStatus }`)  |
| `jira.comment`        | `{ issueKey, body }`                                          | `{ issueKey, commentId }`                      |
| `jira.linkIssues`     | `{ type, inwardIssue, outwardIssue }`                         | `{ linked: true }`                             |
| `jira.addAttachment`  | `{ issueKey, filename, content }`                            | `{ id, filename }`                             |
| `jira.jql`            | `{ jql, limit? }`                                             | `JiraIssue[]` (`{ key, summary, status, url }`) |

- `createIssue` POSTs to `/rest/api/3/issue`. `issueType` defaults to `"Task"`; `description` is converted to Atlassian Document Format (ADF). The result `url` is `${JIRA_BASE_URL}/browse/${key}`.
- `getIssue` GETs `/issue/{key}` and maps it to a flat `JiraIssueDetail` (`assignee` is the display name or `null`).
- `updateIssue` PUTs `{ fields }` to `/issue/{key}` (empty 204 body) and echoes `{ key, updated: true }`.
- `assignIssue` PUTs `{ accountId }` to `/issue/{key}/assignee` (empty 204 body).
- `transition` resolves `to` — if it is a transition **name** it is matched against the issue's available transitions (`GET /issue/{key}/transitions`); a transition **id** passes straight through — then POSTs the transition.
- `listTransitions` GETs `/issue/{key}/transitions` and returns the transitions valid from the issue's current status (`{ id, name, toStatus }`) — useful for discovering a valid `to` before calling `transition`.
- `comment` POSTs to `/issue/{key}/comment` with the body wrapped as ADF.
- `linkIssues` POSTs to `/issueLink` with `{ type: { name }, inwardIssue: { key }, outwardIssue: { key } }` (empty 204 body).
- `addAttachment` POSTs `multipart/form-data` (with the `X-Atlassian-Token: no-check` header) to `/issue/{key}/attachments` and returns the first created attachment `{ id, filename }`.
- `jql` POSTs to `/search` with `maxResults` (defaults to 50) and maps each hit to a flat `JiraIssue`.

A non-2xx response throws, so the durable task retry (`JIRA_RETRY`) handles transient failures. Vendor-side retries are off — the durable retry is the single source of truth.

## Install

```bash
pnpm add @render-lab/tasks-jira @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. This package has no vendor SDK — it calls Jira Cloud with the built-in `fetch`.

## Environment contract

Credentials are read **lazily on first use**, never at import. Missing credentials throw a clear, named error close to the task that needs them.

| Variable         | Required | Purpose                                                            |
| ---------------- | -------- | ------------------------------------------------------------------ |
| `JIRA_BASE_URL`  | required | Jira site base URL, e.g. `https://acme.atlassian.net`.             |
| `JIRA_EMAIL`     | required | Atlassian account email for HTTP Basic auth.                       |
| `JIRA_API_TOKEN` | required | Atlassian API token; combined with the email as `base64(email:token)`. |

## Extending & testing

Each task exports its raw `*Impl`, which depends on a `JiraPort`. `httpPort` accepts an injected `fetchImpl` and `env`, so both the impl and the transport unit-test without network access:

```ts
import { createIssueImpl } from "@render-lab/tasks-jira";

const res = await createIssueImpl(
  { projectKey: "ENG", summary: "Login is broken" },
  {
    jira: {
      baseUrl: "https://acme.atlassian.net",
      createIssue: async () => ({ id: "10001", key: "ENG-42" }),
      transition: async () => {},
      comment: async () => ({ id: "c-1" }),
      search: async () => [],
      getIssue: async () => ({
        key: "ENG-42",
        summary: "Login is broken",
        status: "To Do",
        assignee: null,
        issueType: "Bug",
        url: "https://acme.atlassian.net/browse/ENG-42",
      }),
      updateIssue: async () => {},
      assignIssue: async () => {},
      listTransitions: async () => [],
      linkIssues: async () => {},
      addAttachment: async () => ({ id: "att-1", filename: "log.txt" }),
    },
  },
);
// res.url === "https://acme.atlassian.net/browse/ENG-42"
```

Run the tests with `pnpm -C packages/tasks-jira test`.
