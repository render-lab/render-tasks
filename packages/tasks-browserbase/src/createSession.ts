import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_CONVERGENT_RETRY } from "./retry.js";
import type { CreateSessionInput, CreateSessionResult } from "./types.js";

const MIN_TIMEOUT_SECONDS = 60;
const MAX_TIMEOUT_SECONDS = 21_600;

/**
 * Raw implementation of browserbase.createSession. Find-or-create by the
 * reserved `_render_tasks_idempotency_key` metadata: a retried create
 * re-discovers the existing session (even a terminal one) instead of starting a
 * second paid session.
 */
export async function createSessionImpl(
  ctx: TaskContext,
  input: CreateSessionInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<CreateSessionResult> {
  const key = input.idempotencyKey?.trim();
  if (!key) {
    throw new Error(
      "createSession requires a non-empty idempotencyKey so a retry can find " +
        "the existing session instead of starting a second paid one.",
    );
  }
  if (
    input.timeoutSeconds !== undefined &&
    (!Number.isInteger(input.timeoutSeconds) ||
      input.timeoutSeconds < MIN_TIMEOUT_SECONDS ||
      input.timeoutSeconds > MAX_TIMEOUT_SECONDS)
  ) {
    throw new Error(
      `timeoutSeconds must be an integer between ${MIN_TIMEOUT_SECONDS} and ` +
        `${MAX_TIMEOUT_SECONDS}, received ${input.timeoutSeconds}.`,
    );
  }
  if (input.viewport !== undefined) {
    const { width, height } = input.viewport;
    if (
      !Number.isInteger(width) ||
      width < 1 ||
      !Number.isInteger(height) ||
      height < 1
    ) {
      throw new Error(
        `viewport width and height must be positive integers, received ` +
          `${width}x${height}.`,
      );
    }
  }

  const existing = await deps.browserbase.findSession(key);
  if (existing) return { ...existing, created: false };

  const created = await deps.browserbase.createSession({
    ...input,
    idempotencyKey: key,
  });
  return { ...created, created: true };
}

/**
 * Start a browser session, idempotent by caller
 * key. Convergent retry: the find-before-create makes a retried attempt settle
 * on the same session rather than duplicating paid work.
 */
export const createSession = task(
  { name: "browserbase.createSession", retry: BROWSERBASE_CONVERGENT_RETRY },
  createSessionImpl,
);
