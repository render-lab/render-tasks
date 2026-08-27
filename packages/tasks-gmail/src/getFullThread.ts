import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { GetFullThreadInput, GmailFullThread } from "./types.js";

/** Newest messages to read bodies for when the caller does not say. */
const DEFAULT_MAX_MESSAGES = 20;
/**
 * Per-body character cap.
 *
 * A task's arguments and result are capped at 4 MB, and an email thread carries
 * the whole quoted history in every reply, so a long negotiation can approach
 * that. 20k characters is generous for a message while keeping a 20-message
 * thread near 400 kB.
 */
const DEFAULT_MAX_BODY_CHARS = 20_000;

/**
 * Raw implementation of gmail.getFullThread.
 *
 * `gmail.getThread` returns metadata-only DTOs, so reading a conversation's text
 * meant a getThread plus one getMessage per member at every call site. This does
 * that walk once, bounded.
 *
 * Bounded rather than complete on purpose: the caps are what keep a long thread
 * from exceeding the 4 MB task payload limit, which would otherwise fail the run
 * only on real inboxes. `truncated` reports when a cap actually bit, so a caller
 * can tell a short thread from a clipped one.
 */
export async function getFullThreadImpl(
  ctx: TaskContext,
  input: GetFullThreadInput,
  deps: GmailDeps = defaultDeps,
): Promise<GmailFullThread> {
  const maxMessages = input.maxMessages ?? DEFAULT_MAX_MESSAGES;
  const maxBodyChars = input.maxBodyChars ?? DEFAULT_MAX_BODY_CHARS;

  const thread = await deps.gmail.getThread(input.id);
  // Keep the newest when over the cap: recent messages carry the live context.
  const dropped = Math.max(0, thread.messages.length - maxMessages);
  const wanted = dropped > 0 ? thread.messages.slice(dropped) : thread.messages;

  const full = [];
  let clipped = false;
  for (const m of wanted) {
    const msg = await deps.gmail.getFullMessage(m.id);
    if (msg.body.length > maxBodyChars) {
      clipped = true;
      full.push({ ...msg, body: msg.body.slice(0, maxBodyChars) });
    } else {
      full.push(msg);
    }
  }

  return { id: thread.id, messages: full, truncated: dropped > 0 || clipped };
}

/** Read a whole thread with decoded bodies, bounded to stay under the payload cap. */
export const getFullThread = task(
  { name: "gmail.getFullThread", retry: GMAIL_RETRY },
  getFullThreadImpl,
);
