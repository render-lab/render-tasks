import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_NO_RETRY } from "./retry.js";
import type { RunActionsInput, RunActionsResult } from "./types.js";

const MIN_ACTIONS = 1;
const MAX_ACTIONS = 50;
const DEFAULT_ACTION_TIMEOUT_MS = 30_000;
const MAX_ACTION_TIMEOUT_MS = 120_000;

/**
 * Raw implementation of browserbase.runActions. The port reconnects to the
 * session over CDP, runs the bounded action sequence against the first page
 * (with an exhaustive `never` action switch), and always tears the local
 * connection down. Each action reports the resulting URL and title so partial
 * progress is diagnosable; `extractText` is bounded to caller `maxBytes`.
 */
export async function runActionsImpl(
  ctx: TaskContext,
  input: RunActionsInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<RunActionsResult> {
  if (
    input.actions.length < MIN_ACTIONS ||
    input.actions.length > MAX_ACTIONS
  ) {
    throw new Error(
      `runActions accepts ${MIN_ACTIONS} to ${MAX_ACTIONS} actions, received ` +
        `${input.actions.length}.`,
    );
  }

  const actionTimeoutMs = input.actionTimeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
  if (
    !Number.isInteger(actionTimeoutMs) ||
    actionTimeoutMs < 1 ||
    actionTimeoutMs > MAX_ACTION_TIMEOUT_MS
  ) {
    throw new Error(
      `actionTimeoutMs must be an integer between 1 and ` +
        `${MAX_ACTION_TIMEOUT_MS}, received ${actionTimeoutMs}.`,
    );
  }

  const actions = await deps.browserbase.runActions({
    ...input,
    actionTimeoutMs,
  });
  return { sessionId: input.sessionId, actions };
}

/**
 * Drive a bounded browser action sequence.
 *
 * Zero retries: a click, fill, or navigation is side-effecting and must never
 * be silently replayed after an ambiguous connection failure. Every attempt is
 * one observable run.
 */
export const runActions = task(
  { name: "browserbase.runActions", retry: BROWSERBASE_NO_RETRY },
  runActionsImpl,
);
