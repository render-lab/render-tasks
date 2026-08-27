import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { CreateIssueInput, CreateIssueResult } from "./types.js";

/** Raw implementation of gitlab.createIssue. */
export async function createIssueImpl(
  ctx: TaskContext,
  input: CreateIssueInput,
  deps: GitLabDeps = defaultDeps,
): Promise<CreateIssueResult> {
  const { iid, webUrl } = await deps.gitlab.createIssue(input.project, {
    title: input.title,
    description: input.description,
    labels: input.labels,
  });
  return { iid, url: webUrl };
}

/** Open a new issue in a project. */
export const createIssue = task(
  { name: "gitlab.createIssue", retry: GITLAB_RETRY },
  createIssueImpl,
);
