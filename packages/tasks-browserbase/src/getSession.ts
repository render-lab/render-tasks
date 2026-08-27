import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_READ_RETRY } from "./retry.js";
import type { SessionDTO, SessionIdInput } from "./types.js";

/** Raw implementation of browserbase.getSession — a thin typed read. */
export async function getSessionImpl(
  ctx: TaskContext,
  input: SessionIdInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<SessionDTO> {
  return deps.browserbase.getSession(input.sessionId);
}

/** Read the current session DTO. */
export const getSession = task(
  { name: "browserbase.getSession", retry: BROWSERBASE_READ_RETRY },
  getSessionImpl,
);
