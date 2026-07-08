# @render-lab/tasks-jira

Durable Jira tasks for [Render Workflows](https://render.com/docs/workflows), backed by the Jira Cloud REST v3 API.

```ts
import { createIssue } from "@render-lab/tasks-jira";
```

| Task              | Input                                                              | Output                              |
| ----------------- | ----------------------------------------------------------------- | ----------------------------------- |
| `jira.createIssue`| `{ projectKey, summary, description?, issueType?, labels? }`       | `{ id, key, url }`                  |
| `jira.transition` | `{ issueKey, to }`                                                 | `{ issueKey, to }`                  |
| `jira.comment`    | `{ issueKey, body }`                                               | `{ issueKey, commentId }`          |
| `jira.jql`        | `{ jql, limit? }`                                                  | `JiraIssue[]` (`{ key, summary, status, url }`) |

- `createIssue` POSTs to `/rest/api/3/issue`. `issueType` defaults to `"Task"`; `description` is converted to Atlassian Document Format (ADF). The result `url` is `${JIRA_BASE_URL}/browse/${key}`.
- `transition` resolves `to` — if it is a transition **name** it is matched against the issue's available transitions (`GET /issue/{key}/transitions`); a transition **id** passes straight through — then POSTs the transition.
- `comment` POSTs to `/issue/{key}/comment` with the body wrapped as ADF.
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
    },
  },
);
// res.url === "https://acme.atlassian.net/browse/ENG-42"
```

Run the tests with `pnpm -C packages/tasks-jira test`.
