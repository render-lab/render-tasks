import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { ApplyLabelsInput, ApplyLabelsResult } from "./types.js";

/**
 * Raw implementation of github.applyLabels. This is a pure writer — it always
 * writes. Dry-run behavior belongs in the caller (e.g. the triage workflow
 * decides whether to call this), not baked into the package task, so the task
 * never surprises other consumers by silently no-op'ing on a global env flag.
 */
export async function applyLabelsImpl(
  ctx: TaskContext,
  input: ApplyLabelsInput,
  deps: GitHubDeps = defaultDeps,
): Promise<ApplyLabelsResult> {
  const { owner, repo } = parseRepo(input.repo);
  await deps.github.addLabels(owner, repo, input.issueNumber, input.labels);
  return { issueNumber: input.issueNumber, labels: input.labels };
}

/** Add labels to an issue. */
export const applyLabels = task(
  { name: "github.applyLabels", retry: GITHUB_RETRY },
  applyLabelsImpl,
);
