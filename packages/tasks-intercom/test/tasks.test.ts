import { describe, expect, it, vi } from "vitest";
import { getConversationImpl } from "../src/getConversation.js";
import { replyImpl } from "../src/reply.js";
import { tagUserImpl } from "../src/tagUser.js";
import { createTicketImpl } from "../src/createTicket.js";
import type { IntercomPort } from "../src/client.js";
import type { Conversation } from "../src/types.js";

const conversation: Conversation = {
  id: "123",
  state: "open",
  contactId: "c_1",
  parts: [
    { author: "Ada", body: "My deploy is failing" },
    { author: "Support", body: "Looking into it" },
  ],
};

function port(overrides: Partial<IntercomPort> = {}): IntercomPort {
  return {
    getConversation: vi.fn(async () => conversation),
    reply: vi.fn(async () => ({ id: "part_9" })),
    tagContact: vi.fn(async () => {}),
    createTicket: vi.fn(async () => ({ id: "t_1" })),
    ...overrides,
  };
}

describe("getConversationImpl", () => {
  it("delegates to the port and returns the flattened conversation DTO", async () => {
    const getConversation = vi.fn(async () => conversation);
    const res = await getConversationImpl(
      { conversationId: "123" },
      { intercom: port({ getConversation }) },
    );

    expect(getConversation).toHaveBeenCalledWith("123");
    expect(res).toEqual(conversation);
    expect(res.parts).toHaveLength(2);
  });
});

describe("replyImpl", () => {
  it("defaults the reply type to 'comment' and echoes the conversation id", async () => {
    const reply = vi.fn(async () => ({ id: "part_9" }));
    const res = await replyImpl(
      { conversationId: "123", body: "On it" },
      { intercom: port({ reply }) },
    );

    expect(reply).toHaveBeenCalledWith("123", "On it", "comment");
    expect(res).toEqual({ conversationId: "123", partId: "part_9" });
  });

  it("passes through an explicit 'note' type", async () => {
    const reply = vi.fn(async () => ({ id: "part_note" }));
    await replyImpl(
      { conversationId: "123", body: "internal", type: "note" },
      { intercom: port({ reply }) },
    );

    expect(reply).toHaveBeenCalledWith("123", "internal", "note");
  });
});

describe("tagUserImpl", () => {
  it("tags the contact and echoes contactId + tag", async () => {
    const tagContact = vi.fn(async () => {});
    const res = await tagUserImpl(
      { contactId: "c_1", tag: "vip" },
      { intercom: port({ tagContact }) },
    );

    expect(tagContact).toHaveBeenCalledWith("c_1", "vip");
    expect(res).toEqual({ contactId: "c_1", tag: "vip" });
  });
});

describe("createTicketImpl", () => {
  it("delegates to the port and maps id to ticketId", async () => {
    const createTicket = vi.fn(async () => ({ id: "t_1" }));
    const res = await createTicketImpl(
      { title: "Bug", description: "It broke", contactId: "c_1" },
      { intercom: port({ createTicket }) },
    );

    expect(createTicket).toHaveBeenCalledWith({
      title: "Bug",
      description: "It broke",
      contactId: "c_1",
    });
    expect(res).toEqual({ ticketId: "t_1" });
  });
});
