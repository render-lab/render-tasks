import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { OpenPRInput, PullRequestDTO } from "./types.js";

/** Raw implementation of github.openPR. Opens a pull request. */
export async function openPRImpl(
  ctx: TaskContext,
  input: OpenPRInput,
  deps: GitHubDeps = defaultDeps,
): Promise<PullRequestDTO> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.openPR(owner, repo, {
    title: input.title,
    head: input.head,
    base: input.base,
    body: input.body,
    draft: input.draft,
  });
}

/** Open a pull request from head into base. */
export const openPR = task(
  { name: "github.openPR", retry: GITHUB_RETRY },
  openPRImpl,
);
