import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { getConversation } from "@render-lab/tasks-intercom";
import { summarize } from "@render-lab/tasks-llm";
import { upsertContact, logActivity } from "@render-lab/tasks-hubspot";
import { postMessage } from "@render-lab/tasks-slack";
import { loadConfig, type SupportInput } from "./config.js";

export interface SupportSummary {
  conversationId: string;
  /** HubSpot contact id the summary was logged against. */
  contactId: string;
  /** Whether the HubSpot contact was newly created (vs. updated). */
  contactCreated: boolean;
  /** One-paragraph LLM summary of the conversation. */
  summary: string;
  alerted: boolean;
}

/**
 * support.run — the demo workflow. Four `await`s composing four task packages:
 * read an Intercom conversation, summarize it, sync the contact + note into
 * HubSpot, then alert Slack. tasks-llm is reused verbatim — no LLM glue here.
 * Every `await` on a package task is a durable run on its own instance with that
 * package's retry policy, visible in the dashboard.
 */
export const run = task(
  { name: "support.run" },
  async function run(ctx: TaskContext, input: SupportInput = {}): Promise<SupportSummary> {
    const cfg = loadConfig(input);

    // 1) Chained run: read the Intercom conversation with its parts flattened.
    const conversation = await ctx.run(getConversation, {
      conversationId: cfg.conversationId,
    });

    // 2) Chained run: summarize the transcript into one paragraph.
    const transcript = conversation.parts
      .map((p) => `${p.author}: ${p.body}`)
      .join("\n");
    const { summary } = await ctx.run(summarize, {
      text: transcript || "(empty conversation)",
      instructions:
        "Summarize this support conversation for a CRM activity log: the customer's " +
        "issue, what was done, and any open follow-up. Plain prose, no preamble.",
      maxWords: cfg.maxWords,
      model: cfg.model,
    });

    // 3) Chained runs: find-or-create the HubSpot contact, then log the summary
    //    as a NOTE engagement against it.
    const { contactId, created } = await ctx.run(upsertContact, { email: cfg.email });
    await ctx.run(logActivity, { contactId, note: summary });

    // 4) Chained run: post a Slack notification with the summary + contact id.
    const { delivered } = await ctx.run(postMessage, {
      text: `Support summary synced to HubSpot contact ${contactId}`,
      title: "Support → CRM",
      context: [
        `Conversation: ${conversation.id}`,
        `Contact: ${contactId}${created ? " (new)" : ""}`,
        `State: ${conversation.state}`,
      ],
      markdown: summary,
      channel: cfg.slackChannel,
    });

    return {
      conversationId: conversation.id,
      contactId,
      contactCreated: created,
      summary,
      alerted: delivered,
    };
  },
);
