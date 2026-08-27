import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ExaDeps } from "./client.js";
import { EXA_CREATE_RETRY } from "./retry.js";
import type { CreateWebsetMonitorInput, WebsetMonitorDTO } from "./types.js";

/**
 * Raw implementation of exa.createWebsetMonitor. Validates a five-field Unix
 * cron before spending a call and defaults `timezone` to "Etc/UTC" and
 * `behavior` to "append". Zero retries (EXA_CREATE_RETRY): a monitor has no
 * stable recoverable identity, so a retried create would spawn a second monitor.
 */
export async function createWebsetMonitorImpl(
  ctx: TaskContext,
  input: CreateWebsetMonitorInput,
  deps: ExaDeps = defaultDeps,
): Promise<WebsetMonitorDTO> {
  const fields = input.cron.trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new Error(
      "exa.createWebsetMonitor requires a five-field Unix cron expression.",
    );
  }
  return deps.exa.createWebsetMonitor({
    ...input,
    timezone: input.timezone ?? "Etc/UTC",
    behavior: input.behavior ?? "append",
  });
}

/** Schedule a recurring Webset refresh. */
export const createWebsetMonitor = task(
  { name: "exa.createWebsetMonitor", retry: EXA_CREATE_RETRY },
  createWebsetMonitorImpl,
);
