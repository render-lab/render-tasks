import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type {
  ListOrganizationRepositoriesInput,
  ListOrganizationRepositoriesResult,
} from "./types.js";

/** Raw implementation of github.listOrganizationRepositories. */
export async function listOrganizationRepositoriesImpl(
  ctx: TaskContext,
  input: ListOrganizationRepositoriesInput,
  deps: GitHubDeps = defaultDeps,
): Promise<ListOrganizationRepositoriesResult> {
  return deps.github.listOrganizationRepositories(input.org, {
    type: input.type,
    sort: input.sort,
    direction: input.direction,
    pageSize: input.pageSize,
    startPage: input.startPage,
    limit: input.limit,
    namePrefix: input.namePrefix,
  });
}

/** List repositories in one GitHub organization. */
export const listOrganizationRepositories = task(
  { name: "github.listOrganizationRepositories", retry: GITHUB_RETRY },
  listOrganizationRepositoriesImpl,
);
