import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollUntil } from "@render-lab/tasks-core";
import { defaultDeps, requireInteractions, type DiscordDeps } from "./client.js";
import { AWAIT_BUTTON_RETRY } from "./retry.js";
import type { AwaitButtonInput, AwaitButtonResult } from "./types.js";

/**
 * Raw implementation of discord.awaitButton — a durable human wait.
 *
 * SDK 0.6.0 has no native sleep/await, so this is a poll-with-retry: it throws
 * when no matching button click is recorded yet, and the durable
 * `AWAIT_BUTTON_RETRY` policy re-runs it until a human clicks (or the retries
 * are exhausted).
 *
 * There is no default interaction source (POC limitation); inject
 * `deps.interactions`.
 */
export async function awaitButtonImpl(
  ctx: TaskContext,
  input: AwaitButtonInput,
  deps: DiscordDeps = defaultDeps,
): Promise<AwaitButtonResult> {
  const interactions = requireInteractions(deps);
  const hit = await pollUntil(
    () => interactions.findClick(input.messageId, input.customId),
    `awaitButton: no click yet on ${input.messageId}${
      input.customId ? ` for ${input.customId}` : ""
    }`,
  );
  return { clicked: true, userId: hit.userId, customId: hit.customId };
}

/** Block until a matching button click appears. */
export const awaitButton = task(
  { name: "discord.awaitButton", retry: AWAIT_BUTTON_RETRY },
  awaitButtonImpl,
);
