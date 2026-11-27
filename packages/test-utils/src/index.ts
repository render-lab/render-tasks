import type { TaskContext, TaskDefinition } from "@renderinc/sdk/workflows";

/**
 * A TaskContext for unit tests.
 *
 * SDK 1.0 passes a context as every task function's first argument. Impls in
 * this repo are leaf tasks that never chain, so the honest default for `run` is
 * to throw: a test that unexpectedly chains a subtask should fail loudly rather
 * than receive `undefined`. This mirrors the `fakeDeps` convention, where an
 * un-stubbed port method throws instead of silently returning nothing.
 *
 * Pass `run` to stub chaining for the rare impl that does chain.
 */
export function fakeCtx(
  overrides: Partial<TaskContext> = {},
): TaskContext {
  return {
    // SDK 1.x (>=1.11) carries run metadata on the context. A unit test has no
    // real run, so the IDs are absent, which is what the SDK reports for a run
    // it cannot identify.
    metadata: overrides.metadata ?? {},
    run: overrides.run ??
      (async <TArgs extends unknown[], TResult>(
        task: TaskDefinition<TArgs, TResult>,
        ..._args: TArgs
      ): Promise<TResult> => {
        throw new Error(
          `unexpected ctx.run("${task?.name ?? "unknown"}") - stub it via fakeCtx({ run })`,
        );
      }),
  };
}

/**
 * A TaskContext that executes chained tasks in-process instead of dispatching
 * them to their own instance.
 *
 * `ctx.run` invokes the target's undecorated `func` with this same context, so a
 * whole chain runs inline and recursively. Use it where a test drives a task
 * that really does chain, such as the composition and live tests: `fakeCtx`
 * would throw on the first chained call.
 *
 * This runs everything on one process with no retries and no timeouts, so it
 * verifies wiring and results, not durability.
 */
export function localCtx(): TaskContext {
  const ctx: TaskContext = {
    metadata: {},
    run: async <TArgs extends unknown[], TResult>(
      task: TaskDefinition<TArgs, TResult>,
      ...args: TArgs
    ): Promise<TResult> => {
      if (typeof task?.func !== "function") {
        throw new Error(
          `localCtx: ${String(task?.name ?? task)} is not a task definition`,
        );
      }
      return task.func(ctx, ...args);
    },
  };
  return ctx;
}
