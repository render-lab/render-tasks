import { TaskRegistry } from "@renderinc/sdk/workflows";
import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { searchImpl } from "../src/search.js";
import { draftImpl } from "../src/draft.js";
import { labelImpl } from "../src/label.js";
import { sendImpl } from "../src/send.js";
import { getMessageImpl } from "../src/getMessage.js";
import { getThreadImpl } from "../src/getThread.js";
import { replyImpl } from "../src/reply.js";
import { forwardImpl } from "../src/forward.js";
import { createLabelImpl } from "../src/createLabel.js";
import { archiveImpl } from "../src/archive.js";
import { trashImpl } from "../src/trash.js";
import { awaitReplyImpl } from "../src/awaitReply.js";
import type { GmailDeps, GmailPort } from "../src/client.js";
import type { GmailFullMessage, GmailMessage } from "../src/types.js";

const message: GmailMessage = {
  id: "msg-1",
  threadId: "thread-1",
  from: "alice@example.com",
  subject: "Q3 planning sync",
  snippet: "Here are the notes from our planning call…",
  date: "2026-07-08T09:00:00Z",
};

const fullMessage: GmailFullMessage = {
  ...message,
  to: "me@example.com",
  body: "Here is the full body of the message.",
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
      getFullMessage:
        port.getFullMessage ?? (notCalled("getFullMessage") as any),
      getThread: port.getThread ?? (notCalled("getThread") as any),
      createDraft: port.createDraft ?? (notCalled("createDraft") as any),
      send: port.send ?? (notCalled("send") as any),
      reply: port.reply ?? (notCalled("reply") as any),
      forward: port.forward ?? (notCalled("forward") as any),
      modifyLabels: port.modifyLabels ?? (notCalled("modifyLabels") as any),
      modifyThreadLabels:
        port.modifyThreadLabels ?? (notCalled("modifyThreadLabels") as any),
      listLabels: port.listLabels ?? (notCalled("listLabels") as any),
      createDraftInThread:
        port.createDraftInThread ?? (notCalled("createDraftInThread") as any),
      createLabel: port.createLabel ?? (notCalled("createLabel") as any),
      archive: port.archive ?? (notCalled("archive") as any),
      trash: port.trash ?? (notCalled("trash") as any),
      findReply: port.findReply ?? (notCalled("findReply") as any),
    },
  };
}

describe("searchImpl", () => {
  it("passes query/limit to the port and returns the DTOs unchanged", async () => {
    const search = vi.fn(async () => [message]);

    const res = await searchImpl(
      fakeCtx(),
      { query: "subject:planning newer_than:7d", limit: 10 },
      fakeDeps({ search }),
    );

    expect(search).toHaveBeenCalledWith("subject:planning newer_than:7d", 10);
    expect(res).toEqual([message]);
  });

  it("defaults the limit to 20 when omitted", async () => {
    const search = vi.fn(async () => []);

    await searchImpl(fakeCtx(), { query: "is:unread" }, fakeDeps({ search }));

    expect(search).toHaveBeenCalledWith("is:unread", 20);
  });
});

describe("draftImpl", () => {
  it("creates a draft via the port and echoes the draftId", async () => {
    const createDraft = vi.fn(async () => ({ id: "draft-9" }));

    const res = await draftImpl(
      fakeCtx(),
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
      fakeCtx(),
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
      fakeCtx(),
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

    await labelImpl(fakeCtx(), { messageId: "msg-1" }, fakeDeps({ modifyLabels }));

    expect(modifyLabels).toHaveBeenCalledWith("msg-1", [], []);
  });
});

describe("getMessageImpl", () => {
  it("delegates to getFullMessage and returns the full DTO unchanged", async () => {
    const getFullMessage = vi.fn(async () => fullMessage);

    const res = await getMessageImpl(fakeCtx(), { id: "msg-1" }, fakeDeps({ getFullMessage }));

    expect(getFullMessage).toHaveBeenCalledWith("msg-1");
    expect(res).toEqual(fullMessage);
  });
});

describe("getThreadImpl", () => {
  it("delegates to getThread and returns the thread DTO unchanged", async () => {
    const thread = { id: "thread-1", messages: [message] };
    const getThread = vi.fn(async () => thread);

    const res = await getThreadImpl(fakeCtx(), { id: "thread-1" }, fakeDeps({ getThread }));

    expect(getThread).toHaveBeenCalledWith("thread-1");
    expect(res).toEqual(thread);
  });
});

describe("replyImpl", () => {
  it("replies via the port and maps id → messageId", async () => {
    const reply = vi.fn(async () => ({ id: "sent-1", threadId: "thread-1" }));

    const res = await replyImpl(
      fakeCtx(),
      { messageId: "msg-1", body: "Sounds good" },
      fakeDeps({ reply }),
    );

    expect(reply).toHaveBeenCalledWith("msg-1", "Sounds good");
    expect(res).toEqual({ messageId: "sent-1", threadId: "thread-1" });
  });
});

describe("forwardImpl", () => {
  it("forwards via the port and maps id → messageId", async () => {
    const forward = vi.fn(async () => ({ id: "sent-2", threadId: "thread-9" }));

    const res = await forwardImpl(
      fakeCtx(),
      { messageId: "msg-1", to: "carol@example.com", note: "FYI" },
      fakeDeps({ forward }),
    );

    expect(forward).toHaveBeenCalledWith("msg-1", "carol@example.com", "FYI");
    expect(res).toEqual({ messageId: "sent-2", threadId: "thread-9" });
  });
});

describe("createLabelImpl", () => {
  it("creates a label via the port and returns id + name", async () => {
    const createLabel = vi.fn(async () => ({ id: "Label_5", name: "Triage" }));

    const res = await createLabelImpl(fakeCtx(), { name: "Triage" }, fakeDeps({ createLabel }));

    expect(createLabel).toHaveBeenCalledWith("Triage");
    expect(res).toEqual({ id: "Label_5", name: "Triage" });
  });
});

describe("archiveImpl", () => {
  it("archives via the port and echoes the messageId", async () => {
    const archive = vi.fn(async () => ({ id: "msg-1" }));

    const res = await archiveImpl(fakeCtx(), { messageId: "msg-1" }, fakeDeps({ archive }));

    expect(archive).toHaveBeenCalledWith("msg-1");
    expect(res).toEqual({ messageId: "msg-1" });
  });
});

describe("trashImpl", () => {
  it("trashes via the port and echoes the messageId", async () => {
    const trash = vi.fn(async () => ({ id: "msg-1" }));

    const res = await trashImpl(fakeCtx(), { messageId: "msg-1" }, fakeDeps({ trash }));

    expect(trash).toHaveBeenCalledWith("msg-1");
    expect(res).toEqual({ messageId: "msg-1" });
  });
});

describe("awaitReplyImpl", () => {
  it("throws (to retry) when no reply is present yet", async () => {
    const findReply = vi.fn(async () => null);

    await expect(
      awaitReplyImpl(fakeCtx(), { threadId: "thread-1" }, fakeDeps({ findReply })),
    ).rejects.toThrow(/no reply yet/i);
    expect(findReply).toHaveBeenCalledWith({
      threadId: "thread-1",
      query: undefined,
      afterEpoch: undefined,
    });
  });

  it("returns the reply DTO when a matching reply is present", async () => {
    const findReply = vi.fn(async () => message);

    const res = await awaitReplyImpl(
      fakeCtx(),
      { threadId: "thread-1", query: "from:alice", afterEpoch: 1_700_000_000_000 },
      fakeDeps({ findReply }),
    );

    expect(findReply).toHaveBeenCalledWith({
      threadId: "thread-1",
      query: "from:alice",
      afterEpoch: 1_700_000_000_000,
    });
    expect(res).toEqual(message);
  });
});

it.each(["gmail.send", "gmail.reply", "gmail.forward"])(
  "disables automatic retries for %s",
  (name) => {
    expect(TaskRegistry.getInstance().get(name)?.options?.retry?.max_retries).toBe(0);
  },
);
