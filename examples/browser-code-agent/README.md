# browser-code-agent

A demo Render Workflow that composes **two** agent-execution task packages into
one durable pipeline: it drives a real browser with Browserbase, hands the
result to an E2B code sandbox for analysis, and reads back a bounded report.

```
browserCodeAgent.run(input)
  └─ browserbase.createSession     chained run — idempotent, keepAlive session
  └─ browserbase.runActions        chained run — goto URL, extract bounded text
  └─ browserbase.captureScreenshot chained run — capped PNG (all-or-nothing base64)
  └─ e2b.createSandbox             chained run — idempotent code sandbox
  └─ e2b.writeFiles                chained run — stage /work/page.json + screenshot.png
  └─ e2b.runCode                   chained run — analysis reads files, writes report.md
  └─ e2b.readFile                  chained run — read the capped report BEFORE cleanup
  └─ finally: e2b.killSandbox + browserbase.closeSession  (always run)
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts).
Every `ctx.run` on a package task is a durable run on its own instance with that
package's retry policy, visible in the dashboard.

## What crosses the boundary

The workflow transfers **only bounded JSON between the two vendors**. Browserbase
returns extracted text (capped at 256 KiB) and a screenshot (capped at 512 KiB,
all-or-nothing base64). Those move to E2B through `writeFiles`; the analysis code
receives only file paths — never the text or screenshot bytes inline. `readFile`
returns the capped report (256 KiB) *before* either resource is torn down.

## Storage design

This example does not depend on `tasks-storage`. Browserbase stores session replay
and download artifacts, and E2B provides the temporary filesystem used during code
analysis. The workflow transfers only capped text and a screenshot of at most 512
KiB, reads the capped report before cleanup, and then closes both vendor resources.
The report is not durable after the run. Add a future storage task after `readFile`
if long-term retention is required.

## Prerequisites

```bash
pnpm install
pnpm -r build   # build the task packages this example imports
```

## Run it locally

```bash
cp examples/browser-code-agent/.env.example examples/browser-code-agent/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/browser-code-agent dev
# in another terminal:
render workflows tasks list --local                                    # lists browserCodeAgent.run, ping, + composed tasks
render workflows start browserCodeAgent.run --local --input='[{}]'
```

`browserCodeAgent.run` accepts an optional input object:

| Field           | Default                         | Notes                                             |
| --------------- | ------------------------------- | ------------------------------------------------- |
| `url`           | `BROWSER_CODE_URL` / `https://example.com` | page to visit                          |
| `selector`      | `BROWSER_CODE_SELECTOR` / `body`| element to extract text from                      |
| `analysisCode`  | built-in Python report script   | runs in the sandbox, reads `/work/page.json`      |
| `idempotencyKey`| SHA-256 of `${url}:${selector}` | derives `:browser` and `:sandbox` per-vendor keys |

## Environment

| Variable                 | Required | Purpose                                         |
| ------------------------ | -------- | ----------------------------------------------- |
| `BROWSERBASE_API_KEY`    | yes      | Browserbase session + browser operations        |
| `BROWSERBASE_PROJECT_ID` | no       | needed only when the key can't infer the project |
| `E2B_API_KEY`            | yes      | E2B sandbox lifecycle + code execution          |
| `E2B_API_URL`            | no       | override the E2B API base URL                   |
| `BROWSER_CODE_URL`       | no       | default page to visit                           |
| `BROWSER_CODE_SELECTOR`  | no       | default selector to extract                     |
| `WORKFLOW_SLUG`          | cron     | the deployed Workflow slug the cron job targets |
| `RENDER_API_KEY`         | cron     | auth for the SDK dispatch call                  |
| `RUN_LIVE`               | tests    | set to `1` to run the opt-in live test          |

Credentials are read lazily at first use by each pack, so a missing key fails
close to the task that needs it.

## Tests

```bash
pnpm -C examples/browser-code-agent test        # Tier 1: hermetic composition test, no secrets/network
RUN_LIVE=1 pnpm -C examples/browser-code-agent test:live   # Tier 2: real Browserbase + E2B, bills usage
```

The Tier 1 test in [`test/browser-code-agent.test.ts`](test/browser-code-agent.test.ts)
drives the whole data path through the raw `*Impl` functions with fake vendor
ports — it proves the screenshot base64 is transferred verbatim, the analysis
receives only file paths, the report is read before cleanup, and both cleanup
calls always run.
