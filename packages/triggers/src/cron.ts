import { renderDispatcher, type WorkflowDispatcher } from "./dispatch.js";

export interface RunCronOptions {
  /** Workflow slug. Defaults to env WORKFLOW_SLUG. */
  workflowSlug?: string;
  /** Task name to dispatch. Defaults to env CRON_TASK. */
  task?: string;
  /** Positional args. Defaults to env CRON_INPUT (JSON; array = args, else one arg). */
  args?: unknown[];
  /** Injectable dispatcher (tests pass a fake). */
  dispatcher?: WorkflowDispatcher;
  /**
   * Wait for the run to finish before exiting. Default false: a cron job's job is
   * to *trigger* the run, which then proceeds durably (up to 24h) in the workflow
   * service — waiting would risk the cron process timing out. Set true only for
   * short tasks where you want the outcome in the cron logs.
   */
  wait?: boolean;
  /** Wait cap when wait is true. Default 300000ms. */
  waitTimeoutMs?: number;
}

export interface CronResult {
  runId: string;
  status: string;
  results?: unknown;
}

/** JSON-array = positional args; any other JSON value = a single arg; empty = [{}]. */
function parseArgs(input: string | undefined): unknown[] {
  if (!input) return [{}];
  const parsed: unknown = JSON.parse(input);
  return Array.isArray(parsed) ? parsed : [parsed];
}

/**
 * Dispatch one workflow run — the entry point for a Render cron job. Reads
 * WORKFLOW_SLUG / CRON_TASK / CRON_INPUT from the env by default so the schedule
 * and target are fully Blueprint-configurable.
 */
export async function runCron(options: RunCronOptions = {}): Promise<CronResult> {
  const slug = options.workflowSlug ?? process.env.WORKFLOW_SLUG;
  if (!slug) throw new Error("runCron: set WORKFLOW_SLUG or pass { workflowSlug }.");
  const task = options.task ?? process.env.CRON_TASK;
  if (!task) throw new Error("runCron: set CRON_TASK or pass { task }.");

  const args = options.args ?? parseArgs(process.env.CRON_INPUT);
  const dispatcher = options.dispatcher ?? renderDispatcher({ slug });

  if (options.wait) {
    const r = await dispatcher.run(task, args, options.waitTimeoutMs ?? 300_000);
    return { runId: r.runId, status: r.status, results: r.results };
  }
  const r = await dispatcher.start(task, args);
  return { runId: r.runId, status: "running" };
}
