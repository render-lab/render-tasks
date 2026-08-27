import { boundedText, validateByteLimit, MAX_TEXT_BYTES } from "@render-lab/tasks-core";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_READ_RETRY } from "./retry.js";
import type {
  GetSessionLogsInput,
  GetSessionLogsResult,
  SessionLogDTO,
} from "./types.js";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const DEFAULT_MAX_BYTES = 262_144;

/**
 * Serialize a raw log field to a JSON string. Prefers the structured value
 * (params/result), falling back to the raw body string. Vendor objects never
 * cross the boundary — they are stringified here, then bounded by the task.
 */
function serializeField(structured: unknown, body: string): string {
  if (structured !== null && structured !== undefined) {
    return JSON.stringify(structured);
  }
  return body;
}

/**
 * Raw implementation of browserbase.getSessionLogs. Serializes each log's
 * request/response to JSON, bounds them independently, and stops adding records
 * once the aggregate returned bytes reach `maxBytes` so the result stays under
 * the workflow payload cap.
 */
export async function getSessionLogsImpl(
  ctx: TaskContext,
  input: GetSessionLogsInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<GetSessionLogsResult> {
  const limit =
    input.limit === undefined
      ? DEFAULT_LIMIT
      : Math.min(Math.max(1, Math.trunc(input.limit)), MAX_LIMIT);
  const maxBytes = validateByteLimit(
    input.maxBytes ?? DEFAULT_MAX_BYTES,
    MAX_TEXT_BYTES,
  );

  const raw = await deps.browserbase.getSessionLogs(input.sessionId);
  const available = raw.length;
  const considered = raw.slice(0, limit);

  const logs: SessionLogDTO[] = [];
  let used = 0;
  let hitCap = false;
  for (const log of considered) {
    if (used >= maxBytes) {
      hitCap = true;
      break;
    }
    const request = boundedText(
      serializeField(log.requestParams, log.requestBody),
      maxBytes - used,
    );
    used += request.returnedBytes;
    const response = boundedText(
      serializeField(log.responseResult, log.responseBody),
      Math.max(1, maxBytes - used),
    );
    used += response.returnedBytes;
    logs.push({
      method: log.method,
      pageId: log.pageId,
      timestamp: log.timestamp,
      request,
      response,
    });
  }

  const truncated =
    available > considered.length ||
    hitCap ||
    logs.length < considered.length ||
    logs.some((l) => l.request.truncated || l.response.truncated);

  return {
    sessionId: input.sessionId,
    logs,
    page: {
      returned: logs.length,
      available,
      limit,
      truncated,
    },
  };
}

/** Read bounded CDP session logs. */
export const getSessionLogs = task(
  { name: "browserbase.getSessionLogs", retry: BROWSERBASE_READ_RETRY },
  getSessionLogsImpl,
);
