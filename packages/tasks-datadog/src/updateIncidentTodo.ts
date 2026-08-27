import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_RETRY } from "./retry.js";
import type { IncidentTodoDTO, UpdateIncidentTodoInput } from "./types.js";

/**
 * Raw implementation of datadog.updateIncidentTodo. The patch is absolute
 * (convergent), so it takes the general retry. `dueDate: null` is a meaningful
 * mutation (clear the due date); an update with no mutable field is rejected
 * before the port is called.
 */
export async function updateIncidentTodoImpl(
  ctx: TaskContext,
  input: UpdateIncidentTodoInput,
  deps: DatadogDeps = defaultDeps,
): Promise<IncidentTodoDTO> {
  if (
    input.content === undefined &&
    input.completed === undefined &&
    input.dueDate === undefined &&
    input.assignees === undefined
  ) {
    throw new Error("updateIncidentTodo requires at least one mutable field.");
  }
  return deps.datadog.updateIncidentTodo(input);
}

/** Apply an absolute, convergent todo patch. */
export const updateIncidentTodo = task(
  { name: "datadog.updateIncidentTodo", retry: DATADOG_RETRY },
  updateIncidentTodoImpl,
);
