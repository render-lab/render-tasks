import { describe, expect, it, vi } from "vitest";
import { searchImpl } from "../src/search.js";
import { draftImpl } from "../src/draft.js";
import { labelImpl } from "../src/label.js";
import { sendImpl } from "../src/send.js";
import type { GmailDeps, GmailPort } from "../src/client.js";
import type { GmailMessage } from "../src/types.js";

const message: GmailMessage = {
  id: "msg-1",
  threadId: "thread-1",
  from: "alice@example.com",
  subject: "Q3 planning sync",
  snippet: "Here are the notes from our planning call…",
  date: "2026-07-08T09:00:00Z",
};

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<GmailPort>): GmailDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    gmail: {
      search: port.search ?? (notCalled("search") as any),
      getMessage: port.getMessage ?? (notCalled("getMessage") as any),
      createDraft: port.createDraft ?? (notCalled("createDraft") as any),
      send: port.send ?? (notCalled("send") as any),
      modifyLabels: port.modifyLabels ?? (notCalled("modifyLabels") as any),
    },
  };
}

describe("searchImpl", () => {
  it("passes query/limit to the port and returns the DTOs unchanged", async () => {
    const search = vi.fn(async () => [message]);

    const res = await searchImpl(
      { query: "subject:planning newer_than:7d", limit: 10 },
      fakeDeps({ search }),
    );

    expect(search).toHaveBeenCalledWith("subject:planning newer_than:7d", 10);
    expect(res).toEqual([message]);
  });

  it("defaults the limit to 20 when omitted", async () => {
    const search = vi.fn(async () => []);

    await searchImpl({ query: "is:unread" }, fakeDeps({ search }));

    expect(search).toHaveBeenCalledWith("is:unread", 20);
  });
});

describe("draftImpl", () => {
  it("creates a draft via the port and echoes the draftId", async () => {
    const createDraft = vi.fn(async () => ({ id: "draft-9" }));

    const res = await draftImpl(
      { to: "bob@example.com", subject: "Hi", body: "Hello there" },
      fakeDeps({ createDraft }),
    );

    expect(createDraft).toHaveBeenCalledWith(
      "bob@example.com",
      "Hi",
      "Hello there",
    );
    expect(res).toEqual({ draftId: "draft-9" });
  });
});

describe("sendImpl", () => {
  it("sends via the port and echoes the messageId", async () => {
    const send = vi.fn(async () => ({ id: "sent-7" }));

    const res = await sendImpl(
      { to: "bob@example.com", subject: "Hi", body: "Hello there" },
      fakeDeps({ send }),
    );

    expect(send).toHaveBeenCalledWith("bob@example.com", "Hi", "Hello there");
    expect(res).toEqual({ messageId: "sent-7" });
  });
});

describe("labelImpl", () => {
  it("modifies labels via the port and echoes the messageId", async () => {
    const modifyLabels = vi.fn(async () => undefined);

    const res = await labelImpl(
      { messageId: "msg-1", addLabels: ["STARRED"], removeLabels: ["UNREAD"] },
      fakeDeps({ modifyLabels }),
    );

    expect(modifyLabels).toHaveBeenCalledWith(
      "msg-1",
      ["STARRED"],
      ["UNREAD"],
    );
    expect(res).toEqual({ messageId: "msg-1" });
  });

  it("forwards empty arrays when add/remove are omitted", async () => {
    const modifyLabels = vi.fn(async () => undefined);

    await labelImpl({ messageId: "msg-1" }, fakeDeps({ modifyLabels }));

    expect(modifyLabels).toHaveBeenCalledWith("msg-1", [], []);
  });
});
