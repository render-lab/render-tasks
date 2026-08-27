import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type {
  EnsureOrganizationRepositoryInput,
  EnsureOrganizationRepositoryResult,
  RepositoryDTO,
} from "./types.js";

function isMissing(err: unknown): boolean {
  return (err as { status?: number })?.status === 404;
}

function assertCompatible(existing: RepositoryDTO, input: EnsureOrganizationRepositoryInput): void {
  const problems: string[] = [];
  if (input.visibility !== undefined && existing.visibility !== input.visibility) {
    problems.push(`visibility is ${existing.visibility}`);
  }
  if (input.isTemplate !== undefined && existing.isTemplate !== input.isTemplate) {
    problems.push(`isTemplate is ${existing.isTemplate}`);
  }
  if (problems.length > 0) {
    throw new Error(
      `Existing repository ${existing.fullName} is incompatible: ${problems.join(", ")}.`,
    );
  }
}

/** Raw implementation of github.ensureOrganizationRepository. */
export async function ensureOrganizationRepositoryImpl(
  ctx: TaskContext,
  input: EnsureOrganizationRepositoryInput,
  deps: GitHubDeps = defaultDeps,
): Promise<EnsureOrganizationRepositoryResult> {
  try {
    const existing = await deps.github.getRepository(input.org, input.name);
    assertCompatible(existing, input);
    return { repository: existing, created: false };
  } catch (err: unknown) {
    if (!isMissing(err)) throw err;
  }

  try {
    const created = await deps.github.createOrganizationRepository(input.org, {
      name: input.name,
      description: input.description,
      homepage: input.homepage,
      visibility: input.visibility,
      hasIssues: input.hasIssues,
      hasProjects: input.hasProjects,
      hasWiki: input.hasWiki,
      hasDiscussions: input.hasDiscussions,
      isTemplate: input.isTemplate,
      autoInit: input.autoInit,
      gitignoreTemplate: input.gitignoreTemplate,
      licenseTemplate: input.licenseTemplate,
    });
    return { repository: created, created: true };
  } catch (err: unknown) {
    try {
      const existing = await deps.github.getRepository(input.org, input.name);
      assertCompatible(existing, input);
      return { repository: existing, created: true };
    } catch {
      throw err;
    }
  }
}

/** Find or create an organization repository. */
export const ensureOrganizationRepository = task(
  { name: "github.ensureOrganizationRepository", retry: GITHUB_RETRY },
  ensureOrganizationRepositoryImpl,
);
