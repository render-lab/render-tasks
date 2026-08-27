import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_READ_RETRY } from "./retry.js";
import type {
  GetSessionReplayInput,
  GetSessionReplayResult,
} from "./types.js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Raw implementation of browserbase.getSessionReplay. Returns page metadata and
 * signed playlist URLs only — never HLS manifests or media segments. The port
 * maps timestamps to ISO strings; this task pages the result.
 */
export async function getSessionReplayImpl(
  ctx: TaskContext,
  input: GetSessionReplayInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<GetSessionReplayResult> {
  const limit =
    input.limit === undefined
      ? DEFAULT_LIMIT
      : Math.min(Math.max(1, Math.trunc(input.limit)), MAX_LIMIT);

  const all = await deps.browserbase.getSessionReplay(input.sessionId);
  const available = all.length;
  const pages = all.slice(0, limit);
  return {
    sessionId: input.sessionId,
    pages,
    page: {
      returned: pages.length,
      available,
      limit,
      truncated: available > pages.length,
    },
  };
}

/** Read replay page metadata and playlist URLs. */
export const getSessionReplay = task(
  { name: "browserbase.getSessionReplay", retry: BROWSERBASE_READ_RETRY },
  getSessionReplayImpl,
);
