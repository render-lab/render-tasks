import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getConversationImpl } from "../src/getConversation.js";
import { replyImpl } from "../src/reply.js";
import { tagUserImpl } from "../src/tagUser.js";
import { createTicketImpl } from "../src/createTicket.js";
import { searchConversationsImpl } from "../src/searchConversations.js";
import { assignConversationImpl } from "../src/assignConversation.js";
import { closeConversationImpl } from "../src/closeConversation.js";
import { getContactImpl } from "../src/getContact.js";
import { updateContactImpl } from "../src/updateContact.js";
import { addNoteImpl } from "../src/addNote.js";
import type { IntercomPort } from "../src/client.js";
import type { Contact, Conversation } from "../src/types.js";

const conversation: Conversation = {
  id: "123",
  state: "open",
  contactId: "c_1",
  parts: [
    { author: "Ada", body: "My deploy is failing" },
    { author: "Support", body: "Looking into it" },
  ],
};

const contact: Contact = {
  id: "c_1",
  email: "ada@example.com",
  name: "Ada",
  role: "user",
};

function port(overrides: Partial<IntercomPort> = {}): IntercomPort {
  return {
    getConversation: vi.fn(async () => conversation),
    reply: vi.fn(async () => ({ id: "part_9" })),
    tagContact: vi.fn(async () => {}),
    createTicket: vi.fn(async () => ({ id: "t_1" })),
    searchConversations: vi.fn(async () => [conversation]),
    assignConversation: vi.fn(async () => conversation),
    closeConversation: vi.fn(async () => ({ ...conversation, state: "closed" })),
    getContact: vi.fn(async () => contact),
    updateContact: vi.fn(async () => contact),
    addNote: vi.fn(async () => ({ id: "note_1" })),
    ...overrides,
  };
}

describe("getConversationImpl", () => {
  it("delegates to the port and returns the flattened conversation DTO", async () => {
    const getConversation = vi.fn(async () => conversation);
    const res = await getConversationImpl(
      fakeCtx(),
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
      fakeCtx(),
      { conversationId: "123", body: "On it" },
      { intercom: port({ reply }) },
    );

    expect(reply).toHaveBeenCalledWith("123", "On it", "comment");
    expect(res).toEqual({ conversationId: "123", partId: "part_9" });
  });

  it("passes through an explicit 'note' type", async () => {
    const reply = vi.fn(async () => ({ id: "part_note" }));
    await replyImpl(
      fakeCtx(),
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
      fakeCtx(),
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
      fakeCtx(),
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

describe("searchConversationsImpl", () => {
  it("passes the field query through and returns the conversation DTO[]", async () => {
    const searchConversations = vi.fn(async () => [conversation]);
    const res = await searchConversationsImpl(
      fakeCtx(),
      { field: "state", operator: "=", value: "open" },
      { intercom: port({ searchConversations }) },
    );

    expect(searchConversations).toHaveBeenCalledWith({
      field: "state",
      operator: "=",
      value: "open",
    });
    expect(res).toEqual([conversation]);
  });
});

describe("assignConversationImpl", () => {
  it("passes conversation, admin and assignee ids to the port", async () => {
    const assignConversation = vi.fn(async () => conversation);
    const res = await assignConversationImpl(
      fakeCtx(),
      { conversationId: "123", adminId: "a_1", assigneeId: "a_2" },
      { intercom: port({ assignConversation }) },
    );

    expect(assignConversation).toHaveBeenCalledWith("123", "a_1", "a_2");
    expect(res).toEqual(conversation);
  });
});

describe("closeConversationImpl", () => {
  it("passes conversation and admin ids and returns the updated DTO", async () => {
    const closeConversation = vi.fn(async () => ({
      ...conversation,
      state: "closed",
    }));
    const res = await closeConversationImpl(
      fakeCtx(),
      { conversationId: "123", adminId: "a_1" },
      { intercom: port({ closeConversation }) },
    );

    expect(closeConversation).toHaveBeenCalledWith("123", "a_1");
    expect(res.state).toBe("closed");
  });
});

describe("getContactImpl", () => {
  it("delegates to the port and returns the contact DTO", async () => {
    const getContact = vi.fn(async () => contact);
    const res = await getContactImpl(
      fakeCtx(),
      { contactId: "c_1" },
      { intercom: port({ getContact }) },
    );

    expect(getContact).toHaveBeenCalledWith("c_1");
    expect(res).toEqual(contact);
  });
});

describe("updateContactImpl", () => {
  it("passes the updatable fields through and returns the contact DTO", async () => {
    const updateContact = vi.fn(async () => ({
      ...contact,
      name: "Ada Lovelace",
    }));
    const res = await updateContactImpl(
      fakeCtx(),
      { contactId: "c_1", name: "Ada Lovelace" },
      { intercom: port({ updateContact }) },
    );

    expect(updateContact).toHaveBeenCalledWith({
      contactId: "c_1",
      name: "Ada Lovelace",
    });
    expect(res.name).toBe("Ada Lovelace");
  });
});

describe("addNoteImpl", () => {
  it("posts the note as the admin and echoes the conversation id + part id", async () => {
    const addNote = vi.fn(async () => ({ id: "note_1" }));
    const res = await addNoteImpl(
      fakeCtx(),
      { conversationId: "123", adminId: "a_1", body: "internal context" },
      { intercom: port({ addNote }) },
    );

    expect(addNote).toHaveBeenCalledWith("123", "a_1", "internal context");
    expect(res).toEqual({ conversationId: "123", partId: "note_1" });
  });
});
