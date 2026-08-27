import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getConversationImpl } from "@render-lab/tasks-intercom";
import type { Conversation } from "@render-lab/tasks-intercom";
import { summarizeImpl } from "@render-lab/tasks-llm";
import type { ChatRequest, ChatResult } from "@render-lab/tasks-llm";
import { upsertContactImpl, logActivityImpl } from "@render-lab/tasks-hubspot";
import { postMessageImpl } from "@render-lab/tasks-slack";

// Tier 1: composition test. Wires the four package *impls* together with fakes
// injected at the vendor boundary — no network, no secrets. Proves the data flows
// Intercom conversation -> LLM summary -> HubSpot contact + note -> Slack alert.

const chatReturning =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

describe("support-to-crm composition", () => {
  it("summarizes a conversation, logs it to the resolved contact, and posts to Slack", async () => {
    const summaryText = "Customer hit a 500 on checkout; asked for a refund timeline.";

    // 1) Read the conversation with a fake Intercom port.
    const conversation: Conversation = {
      id: "conv_1",
      state: "open",
      contactId: "contact_intercom_1",
      parts: [
        { author: "Jane (customer)", body: "Checkout keeps failing with a 500." },
        { author: "Support", body: "Sorry! Can you share the order id?" },
      ],
    };
    const getConversation = vi.fn(async () => conversation);
    const conv = await getConversationImpl(
      fakeCtx(),
      { conversationId: "conv_1" },
      { intercom: { getConversation } } as any,
    );
    expect(getConversation).toHaveBeenCalledTimes(1);
    expect(getConversation.mock.calls[0]![0]).toBe("conv_1");
    expect(conv.parts).toHaveLength(2);

    // 2) Summarize the conversation parts with a fake LLM chat port.
    const transcript = conv.parts.map((p) => `${p.author}: ${p.body}`).join("\n");
    const { summary } = await summarizeImpl(
      fakeCtx(),
      { text: transcript, maxWords: 60 },
      { chat: chatReturning(summaryText) },
    );
    expect(summary).toBe(summaryText);

    // 3) Upsert the contact by email, then log the summary as a note against it.
    const upsertContact = vi.fn(async () => ({ id: "hs_contact_9", created: true }));
    const logActivity = vi.fn(async () => ({ id: "note_7" }));
    const hubspot = { upsertContact, logActivity, createDeal: vi.fn() };

    const { contactId, created } = await upsertContactImpl(
      fakeCtx(),
      { email: "jane@acme.com" },
      { hubspot } as any,
    );
    expect(upsertContact).toHaveBeenCalledTimes(1);
    expect(upsertContact.mock.calls[0]![0]).toBe("jane@acme.com");
    expect(contactId).toBe("hs_contact_9");
    expect(created).toBe(true);

    const activity = await logActivityImpl(
      fakeCtx(),
      { contactId, note: summary },
      { hubspot } as any,
    );
    expect(logActivity).toHaveBeenCalledTimes(1);
    // The note is logged to the *resolved* HubSpot contact, carrying the summary.
    expect(logActivity.mock.calls[0]![0]).toBe("hs_contact_9");
    expect(logActivity.mock.calls[0]![1]).toBe(summaryText);
    expect(activity.contactId).toBe("hs_contact_9");
    expect(activity.engagementId).toBe("note_7");

    // 4) Alert Slack with a fake webhook port; the summary + contact id must reach it.
    const post = vi.fn(async () => true);
    const { delivered } = await postMessageImpl(
      fakeCtx(),
      {
        text: `Support summary logged to HubSpot contact ${contactId}`,
        markdown: summary,
        context: [`Contact: ${contactId}`, `Conversation: ${conv.id}`],
      },
      { slack: { post } },
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(delivered).toBe(true);
    const payload = JSON.stringify(post.mock.calls[0]![0]);
    expect(payload).toContain(summaryText);
    expect(payload).toContain(contactId);
  });
});
