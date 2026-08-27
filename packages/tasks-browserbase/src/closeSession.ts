import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_CONVERGENT_RETRY } from "./retry.js";
import type {
  CloseSessionResult,
  SessionIdInput,
  SessionStatus,
} from "./types.js";

const TERMINAL_STATES: readonly SessionStatus[] = [
  "COMPLETED",
  "ERROR",
  "TIMED_OUT",
];

/**
 * Raw implementation of browserbase.closeSession. Convergent: it reads the
 * session first and only sends `REQUEST_RELEASE` for a still-active session, so
 * a retried close after a lost response re-reads the now-terminal session and
 * returns `changed: false` rather than releasing twice.
 */
export async function closeSessionImpl(
  ctx: TaskContext,
  input: SessionIdInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<CloseSessionResult> {
  const current = await deps.browserbase.getSession(input.sessionId);
  if (TERMINAL_STATES.includes(current.status)) {
    return {
      sessionId: current.sessionId,
      status: current.status,
      changed: false,
    };
  }

  const released = await deps.browserbase.closeSession(input.sessionId);
  return {
    sessionId: released.sessionId,
    status: released.status,
    changed: true,
  };
}

/** Release a session; convergent on repeat. */
export const closeSession = task(
  { name: "browserbase.closeSession", retry: BROWSERBASE_CONVERGENT_RETRY },
  closeSessionImpl,
);
