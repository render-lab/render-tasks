import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { openThread, awaitReaction, postMessage } from "@render-lab/tasks-slack";
import { loadConfig, type ApprovalInput } from "./config.js";

export interface ApprovalResult {
  /** True once a human added the approve reaction (the run parks until then). */
  approved: boolean;
  /** User ids who added the approve reaction. */
  approvers: string[];
  /** The thread anchor the approval was requested on. */
  channel: string;
  ts: string;
}

/**
 * approval.runApproval — a durable human-in-the-loop gate. ~15 lines of glue over
 * @render-lab/tasks-slack:
 *
 *   openThread     chained run — posts the request, returns the thread anchor
 *   awaitReaction  chained run — DURABLY BLOCKS until a human reacts (poll-with-retry)
 *   postMessage    chained run — announces the outcome
 *
 * SDK 0.6.0 has no native sleep/await, so `awaitReaction` throws until the
 * approve emoji appears and its AWAIT_RETRY policy re-runs it (~every 10s for up
 * to ~1h). The run parks on that step across restarts — the durable wait made
 * concrete: nothing else executes until a person clicks the reaction.
 */
export const runApproval = task(
  { name: "approval.runApproval" },
  async function runApproval(ctx: TaskContext, input: ApprovalInput = {}): Promise<ApprovalResult> {
    const cfg = loadConfig(input);

    // 1) Post the approval request as a thread root (Web API — needs a bot token).
    const thread = await ctx.run(openThread, { channel: cfg.channel, text: cfg.text });

    // 2) Durably block until a human reacts with the approve emoji.
    const reaction = await ctx.run(awaitReaction, {
      channel: thread.channel,
      ts: thread.ts,
      emoji: cfg.emoji,
    });

    // 3) Announce the outcome (incoming webhook; console fallback if unset).
    const who = reaction.users.map((u) => `<@${u}>`).join(", ") || "someone";
    await ctx.run(postMessage, {
      text: `Approved by ${who} :${reaction.emoji}:`,
      channel: cfg.channel,
    });

    return {
      approved: true,
      approvers: reaction.users,
      channel: thread.channel,
      ts: thread.ts,
    };
  },
);
