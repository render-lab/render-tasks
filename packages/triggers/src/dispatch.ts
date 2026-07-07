import { Render } from "@renderinc/sdk";

/** Outcome of a bounded, waited dispatch. */
export interface RunOutcome {
  runId: string;
  status: string;
  results?: unknown;
  /** true if the wait timed out before the run finished (status is provisional). */
  timedOut: boolean;
}

/**
 * The slice of the Render Workflows client the trigger layer needs. Depending on
 * this port (rather than `Render` directly) lets the server and cron helper be
 * unit-tested with a fake — no API key, no network.
 */
export interface WorkflowDispatcher {
  /** Fire-and-forget: start a run and return its id immediately. */
  start(task: string, args: unknown[]): Promise<{ runId: string }>;
  /** Start a run and wait up to `timeoutMs` for it to finish. */
  run(task: string, args: unknown[], timeoutMs: number): Promise<RunOutcome>;
}

/**
 * Default dispatcher backed by the Render SDK client. This is a cross-service
 * call — the trigger service starts a run on a *different* (Workflow) service by
 * task slug (`{workflow-slug}/{task-name}`) over the Render API.
 */
export function renderDispatcher(opts: { slug: string; client?: Render }): WorkflowDispatcher {
  const client = opts.client ?? new Render();
  const slugFor = (task: string) => `${opts.slug}/${task}`;

  return {
    async start(task, args) {
      const started = await client.workflows.startTask(slugFor(task), args);
      return { runId: started.taskRunId };
    },

    async run(task, args, timeoutMs) {
      const started = await client.workflows.startTask(slugFor(task), args);
      const runId = started.taskRunId;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      });
      try {
        const details = await Promise.race([started.get(), timeout]);
        if (details === null) return { runId, status: "running", timedOut: true };
        return { runId, status: details.status, results: details.results, timedOut: false };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}
