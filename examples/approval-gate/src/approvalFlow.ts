import { flow, type FlowContext } from "@renderinc/sdk/workflows";
import { openThread, postMessage, webApiPort, SLACK_RETRY, type ThreadRef } from "@render-lab/tasks-slack";
import { loadConfig, type ApprovalInput } from "./config.js";
import type { ApprovalResult } from "./approval.js";

async function readApprovers(thread: ThreadRef, emoji: string): Promise<string[] | null> {
  const reactions = await webApiPort().getReactions(thread.channel, thread.ts);
  return reactions.find(reaction => reaction.name === emoji)?.users ?? null;
}

export async function approvalFlowImpl(ctx: FlowContext, input: ApprovalInput = {}): Promise<ApprovalResult> {
  const config = await ctx.step("loadConfig", () => loadConfig(input));
  const thread = await ctx.invoke(openThread, [{ channel: config.channel, text: config.text }]);
  for (let poll = 0; poll <= 360; poll++) {
    if (poll > 0) await ctx.sleep("10s");
    const users = await ctx.step("readApprovers", readApprovers, [thread, config.emoji], { retry: SLACK_RETRY });
    if (users !== null) {
      const who = users.map(user => `<@${user}>`).join(", ") || "someone";
      await ctx.invoke(postMessage, [{ channel: thread.channel, text: `Approved by ${who} :${config.emoji}:` }]);
      return { ...thread, approved: true, approvers: users };
    }
  }
  return { ...thread, approved: false, approvers: [] };
}

export const approvalFlow = flow({ name: "approval.waitForApproval" }, approvalFlowImpl);
