import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { ListTeamsInput, TeamRef } from "./types.js";

/** Raw implementation of linear.listTeams. */
export async function listTeamsImpl(
  ctx: TaskContext,
  input: ListTeamsInput = {},
  deps: LinearDeps = defaultDeps,
): Promise<TeamRef[]> {
  return deps.linear.listTeams(input);
}

/** List teams, for discovering a teamId. */
export const listTeams = task(
  { name: "linear.listTeams", retry: LINEAR_RETRY },
  listTeamsImpl,
);
