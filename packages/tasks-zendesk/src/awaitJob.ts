import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ZendeskDeps } from "./client.js";
import { ZENDESK_AWAIT_RETRY } from "./retry.js";
import type { AwaitJobInput, ZendeskJob } from "./types.js";

/**
 * Raw implementation of zendesk.awaitJob. Poll-by-throwing under the
 * fixed-interval await retry: throw a progress error while the job is `queued`
 * or `working` so the durable retry re-polls; return the completed job; throw a
 * terminal error for `failed`/`killed` so a failure is never retried as ordinary
 * progress. Zendesk has no cancel operation for `update_many` jobs, so there is
 * no cancel task. Status handling is exhaustive.
 */
export async function awaitJobImpl(
  ctx: TaskContext,
  input: AwaitJobInput,
  deps: ZendeskDeps = defaultDeps,
): Promise<ZendeskJob> {
  const job = await deps.zendesk.getJobStatus(input.jobId);
  switch (job.status) {
    case "completed":
      return job;
    case "queued":
    case "working":
      throw new Error(
        `Zendesk job ${input.jobId} is still ${job.status} (${job.progress}/${job.total}).`,
      );
    case "failed":
    case "killed":
      throw new Error(
        `Zendesk job ${input.jobId} ended with status ${job.status}${
          job.message ? `: ${job.message}` : ""
        }.`,
      );
    default: {
      const exhaustive: never = job.status;
      throw new Error(`Unknown Zendesk job status: ${exhaustive}`);
    }
  }
}

/** Block until a bulk/async job completes, or throw on failure. */
export const awaitJob = task(
  { name: "zendesk.awaitJob", retry: ZENDESK_AWAIT_RETRY },
  awaitJobImpl,
);
