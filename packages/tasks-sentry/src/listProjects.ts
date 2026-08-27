import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { ListProjectsInput, SentryProject } from "./types.js";

/** Raw implementation of sentry.listProjects. */
export async function listProjectsImpl(
  ctx: TaskContext,
  _input: ListProjectsInput,
  deps: SentryDeps = defaultDeps,
): Promise<SentryProject[]> {
  return deps.sentry.listProjects();
}

/** List the org's projects. */
export const listProjects = task(
  { name: "sentry.listProjects", retry: SENTRY_RETRY },
  listProjectsImpl,
);
