import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { MAX_TEXT_BYTES, boundedText, validateByteLimit } from "@render-lab/tasks-core";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_READ_RETRY } from "./retry.js";
import type {
  GetSandboxLogsInput,
  GetSandboxLogsResult,
  SandboxLogDTO,
} from "./types.js";

/** Default and maximum number of log lines requested from the vendor. */
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1_000;
/** Default aggregate cap across all returned log messages. */
const DEFAULT_MAX_BYTES = 262_144;

/**
 * Raw implementation of e2b.getSandboxLogs. Requests at most `limit` lines
 * (default 100, capped at 1,000) and gives each message an even share of the
 * `maxBytes` aggregate budget, stopping once the returned bytes reach the limit.
 * The vendor's next cursor is passed through so a caller can page forward.
 */
export async function getSandboxLogsImpl(
  ctx: TaskContext,
  input: GetSandboxLogsInput,
  deps: E2BDeps = defaultDeps,
): Promise<GetSandboxLogsResult> {
  const limit = Math.min(Math.max(input.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const maxBytes = validateByteLimit(input.maxBytes ?? DEFAULT_MAX_BYTES, MAX_TEXT_BYTES);

  const raw = await deps.e2b.getSandboxLogs({ ...input, limit });

  const perMessage = Math.max(1, Math.floor(maxBytes / limit));
  const logs: SandboxLogDTO[] = [];
  let used = 0;
  for (const entry of raw.logs) {
    if (used >= maxBytes) break;
    const budget = Math.min(perMessage, maxBytes - used);
    const message = boundedText(entry.message, budget);
    used += message.returnedBytes;
    logs.push({
      timestamp: entry.timestamp,
      level: entry.level,
      message,
      logger: entry.logger,
    });
  }

  return {
    sandboxId: input.sandboxId,
    logs,
    cursor: raw.cursor,
    page: {
      returned: logs.length,
      available: raw.logs.length,
      limit,
      truncated: logs.length < raw.logs.length,
    },
  };
}

/** Page through a sandbox's logs with a bounded byte budget. */
export const getSandboxLogs = task(
  { name: "e2b.getSandboxLogs", retry: E2B_READ_RETRY },
  getSandboxLogsImpl,
);
