import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { appendBlockImpl, type AppendBlockInput } from "@render-lab/tasks-notion";

// Notion may have appended blocks before the response is lost.
export const appendFinding = task(
  { name: "durableAgent.appendFinding", retry: { maxRetries: 0, waitDurationMs: 0 } },
  (ctx: TaskContext, input: AppendBlockInput) => appendBlockImpl(ctx, input),
);
