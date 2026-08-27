import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { UpdateRepositoryInput, UpdateRepositoryResult } from "./types.js";

/** Raw implementation of github.updateRepository. */
export async function updateRepositoryImpl(
  ctx: TaskContext,
  input: UpdateRepositoryInput,
  deps: GitHubDeps = defaultDeps,
): Promise<UpdateRepositoryResult> {
  const repository = await deps.github.updateRepository(input.owner, input.repo, {
    name: input.name,
    description: input.description,
    homepage: input.homepage,
    visibility: input.visibility,
    defaultBranch: input.defaultBranch,
    hasIssues: input.hasIssues,
    hasProjects: input.hasProjects,
    hasWiki: input.hasWiki,
    hasDiscussions: input.hasDiscussions,
    isTemplate: input.isTemplate,
    archived: input.archived,
  });
  return { repository };
}

/** Update convergent repository settings. */
export const updateRepository = task(
  { name: "github.updateRepository", retry: GITHUB_RETRY },
  updateRepositoryImpl,
);
