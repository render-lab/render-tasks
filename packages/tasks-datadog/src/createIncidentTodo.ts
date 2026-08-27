import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_NO_RETRY } from "./retry.js";
import type { CreateIncidentTodoInput, IncidentTodoDTO } from "./types.js";

/**
 * Raw implementation of datadog.createIncidentTodo. Todo creation is not
 * idempotent — a retry would add a duplicate task item — so it runs with zero
 * retries.
 */
export async function createIncidentTodoImpl(
  ctx: TaskContext,
  input: CreateIncidentTodoInput,
  deps: DatadogDeps = defaultDeps,
): Promise<IncidentTodoDTO> {
  return deps.datadog.createIncidentTodo(input);
}

/** Add a follow-up item (non-idempotent, no retry). */
export const createIncidentTodo = task(
  { name: "datadog.createIncidentTodo", retry: DATADOG_NO_RETRY },
  createIncidentTodoImpl,
);
