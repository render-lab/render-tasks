import { describe, expect, it, vi } from "vitest";
import { fakeCtx } from "@render-lab/test-utils";

import { buildRawMessage, replyHeaders } from "../src/client.js";
import { draftReplyImpl } from "../src/draftReply.js";
import { labelThreadImpl } from "../src/labelThread.js";
import { listLabelsImpl } from "../src/listLabels.js";
import { getFullThreadImpl } from "../src/getFullThread.js";
import type { GmailDeps, GmailPort } from "../src/client.js";
import type { GmailFullMessage, GmailMessage } from "../src/types.js";

function fakeDeps(port: Partial<GmailPort>): GmailDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    gmail: {
      search: port.search ?? (notCalled("search") as any),
      getMessage: port.getMessage ?? (notCalled("getMessage") as any),
      getFullMessage: port.getFullMessage ?? (notCalled("getFullMessage") as any),
      getThread: port.getThread ?? (notCalled("getThread") as any),
      createDraft: port.createDraft ?? (notCalled("createDraft") as any),
      send: port.send ?? (notCalled("send") as any),
      reply: port.reply ?? (notCalled("reply") as any),
      forward: port.forward ?? (notCalled("forward") as any),
      modifyLabels: port.modifyLabels ?? (notCalled("modifyLabels") as any),
      modifyThreadLabels:
        port.modifyThreadLabels ?? (notCalled("modifyThreadLabels") as any),
      createLabel: port.createLabel ?? (notCalled("createLabel") as any),
      listLabels: port.listLabels ?? (notCalled("listLabels") as any),
      createDraftInThread:
        port.createDraftInThread ?? (notCalled("createDraftInThread") as any),
      archive: port.archive ?? (notCalled("archive") as any),
      trash: port.trash ?? (notCalled("trash") as any),
      findReply: port.findReply ?? (notCalled("findReply") as any),
    },
  };
}

/** A raw Gmail message with the headers replyHeaders reads. */
const rawWith = (headers: Record<string, string>, threadId = "t-1") => ({
  id: "m-1",
  threadId,
  payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })) },
});

/** Decode a base64url `raw` field back to the RFC822 text. */
const decodeRaw = (raw: string): string =>
  Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

describe("replyHeaders", () => {
  it("carries Message-ID into In-Reply-To and appends it to References", () => {
    const { headers } = replyHeaders(
      rawWith({
        From: "alice@example.com",
        Subject: "Sponsorship",
        "Message-ID": "<m2@example.com>",
        References: "<m1@example.com>",
      }) as any,
    );

    expect(headers["In-Reply-To"]).toBe("<m2@example.com>");
    expect(headers["References"]).toBe("<m1@example.com> <m2@example.com>");
  });

  it("starts a References chain when the original has none", () => {
    const { headers } = replyHeaders(
      rawWith({ Subject: "Hi", "Message-ID": "<first@example.com>" }) as any,
    );
    expect(headers["References"]).toBe("<first@example.com>");
  });

  it("addresses the reply to the original sender", () => {
    const { to } = replyHeaders(
      rawWith({ From: "Alice <alice@example.com>", Subject: "Hi" }) as any,
    );
    expect(to).toBe("Alice <alice@example.com>");
  });

  it("adds one Re: prefix", () => {
    expect(replyHeaders(rawWith({ Subject: "Sponsorship" }) as any).subject).toBe(
      "Re: Sponsorship",
    );
  });

  it("never stacks Re:, so a rerun cannot drift the subject out of the thread", () => {
    // Gmail threads only when the Subject matches, so "Re: Re: x" breaks it.
    for (const already of ["Re: Sponsorship", "RE: Sponsorship", "re: Sponsorship"]) {
      expect(replyHeaders(rawWith({ Subject: already }) as any).subject).toBe(already);
    }
  });

  it("tolerates a missing Subject rather than producing 'Re: undefined'", () => {
    expect(replyHeaders(rawWith({ From: "a@b.com" }) as any).subject).toBe("Re: ");
  });
});

describe("buildRawMessage", () => {
  it("emits threading headers before the content headers", () => {
    const text = decodeRaw(
      buildRawMessage("a@b.com", "Re: Hi", "body", {
        "In-Reply-To": "<m1@x>",
        References: "<m0@x> <m1@x>",
      }),
    );
    const lines = text.split("\r\n");

    expect(lines[0]).toBe("To: a@b.com");
    expect(lines[1]).toBe("Subject: Re: Hi");
    expect(lines.indexOf("In-Reply-To: <m1@x>")).toBeLessThan(
      lines.indexOf("Content-Type: text/plain; charset=UTF-8"),
    );
  });

  it("skips headers with an empty value, rather than emitting a bare name", () => {
    const text = decodeRaw(
      buildRawMessage("a@b.com", "Hi", "body", { "In-Reply-To": "", References: "<m1@x>" }),
    );
    expect(text).not.toContain("In-Reply-To");
    expect(text).toContain("References: <m1@x>");
  });

  it("produces base64url, with no +, / or = padding", () => {
    const raw = buildRawMessage(
      "a@b.com",
      "Subject with ??? and ~~~ padding",
      "x".repeat(200),
    );
    expect(raw).not.toMatch(/[+/=]/);
  });

  it("round-trips unicode in the subject and body", () => {
    const text = decodeRaw(
      buildRawMessage("a@b.com", "Café — 日本語", "Grüße 🎉 — naïve"),
    );
    expect(text).toContain("Subject: Café — 日本語");
    expect(text).toContain("Grüße 🎉 — naïve");
  });

  it("emits a From header when given, for sending as an alias", () => {
    const text = decodeRaw(
      buildRawMessage("a@b.com", "Re: Hi", "body", {
        "In-Reply-To": "<m1@x>",
        From: "DevRel <devrel@example.com>",
      }),
    );
    expect(text).toContain("From: DevRel <devrel@example.com>");
  });

  it("separates headers from the body with a blank line", () => {
    const text = decodeRaw(buildRawMessage("a@b.com", "Hi", "the body"));
    expect(text).toMatch(/\r\n\r\nthe body$/);
  });
});

describe("draftReplyImpl", () => {
  it("drafts into the thread and echoes the ids back", async () => {
    const createDraftInThread = vi.fn(async () => ({
      id: "draft-1",
      threadId: "t-9",
      messageId: "m-9",
    }));

    const res = await draftReplyImpl(
      fakeCtx(),
      { threadId: "t-9", body: "thanks!" },
      fakeDeps({ createDraftInThread }),
    );

    expect(createDraftInThread).toHaveBeenCalledWith("t-9", "thanks!", undefined, undefined);
    expect(res).toEqual({ draftId: "draft-1", threadId: "t-9", messageId: "m-9" });
  });

  it("forwards an explicit messageId when the caller picks the message", async () => {
    const createDraftInThread = vi.fn(async () => ({ id: "d", threadId: "t-9" }));

    await draftReplyImpl(
      fakeCtx(),
      { threadId: "t-9", body: "b", messageId: "m-3" },
      fakeDeps({ createDraftInThread }),
    );

    expect(createDraftInThread).toHaveBeenCalledWith("t-9", "b", "m-3", undefined);
  });

  it("passes a send-as address through when one is given", async () => {
    const createDraftInThread = vi.fn(async () => ({ id: "d", threadId: "t-9" }));

    await draftReplyImpl(
      fakeCtx(),
      { threadId: "t-9", body: "b", from: "DevRel <devrel@example.com>" },
      fakeDeps({ createDraftInThread }),
    );

    expect(createDraftInThread).toHaveBeenCalledWith(
      "t-9",
      "b",
      undefined,
      "DevRel <devrel@example.com>",
    );
  });

  it("omits the sender when none is given, so Gmail uses the default", async () => {
    const createDraftInThread = vi.fn(async () => ({ id: "d", threadId: "t-9" }));

    await draftReplyImpl(
      fakeCtx(),
      { threadId: "t-9", body: "b" },
      fakeDeps({ createDraftInThread }),
    );

    expect(createDraftInThread).toHaveBeenCalledWith("t-9", "b", undefined, undefined);
  });

  it("never sends: only the draft port method is touched", async () => {
    // fakeDeps throws on every un-stubbed method, so a stray send/reply fails here.
    const createDraftInThread = vi.fn(async () => ({ id: "d", threadId: "t" }));
    await expect(
      draftReplyImpl(fakeCtx(), { threadId: "t", body: "b" }, fakeDeps({ createDraftInThread })),
    ).resolves.toBeDefined();
  });
});

describe("labelThreadImpl", () => {
  it("applies to the thread and defaults both lists to empty", async () => {
    const modifyThreadLabels = vi.fn(async () => {});

    const res = await labelThreadImpl(
      fakeCtx(),
      { threadId: "t-1", addLabels: ["Label_1"] },
      fakeDeps({ modifyThreadLabels }),
    );

    expect(modifyThreadLabels).toHaveBeenCalledWith("t-1", ["Label_1"], []);
    expect(res).toEqual({ threadId: "t-1" });
  });

  it("passes removals through", async () => {
    const modifyThreadLabels = vi.fn(async () => {});
    await labelThreadImpl(
      fakeCtx(),
      { threadId: "t-2", removeLabels: ["INBOX"] },
      fakeDeps({ modifyThreadLabels }),
    );
    expect(modifyThreadLabels).toHaveBeenCalledWith("t-2", [], ["INBOX"]);
  });
});

describe("listLabelsImpl", () => {
  it("returns the labels under a labels key", async () => {
    const listLabels = vi.fn(async () => [{ id: "Label_1", name: "intake/processed" }]);

    const res = await listLabelsImpl(fakeCtx(), fakeDeps({ listLabels }));

    expect(res).toEqual({ labels: [{ id: "Label_1", name: "intake/processed" }] });
  });
});

describe("getFullThreadImpl", () => {
  const meta = (id: string): GmailMessage => ({
    id,
    threadId: "t-1",
    from: "a@b.com",
    subject: "Hi",
    snippet: "...",
    date: "2026-01-01",
  });
  const full = (id: string, body: string): GmailFullMessage => ({
    ...meta(id),
    to: "me@x.com",
    body,
  });

  it("reads a body for every message and reports no truncation", async () => {
    const getThread = vi.fn(async () => ({ id: "t-1", messages: [meta("m1"), meta("m2")] }));
    const getFullMessage = vi.fn(async (id: string) => full(id, `body-${id}`));

    const res = await getFullThreadImpl(
      fakeCtx(),
      { id: "t-1" },
      fakeDeps({ getThread, getFullMessage }),
    );

    expect(res.messages.map((m) => m.body)).toEqual(["body-m1", "body-m2"]);
    expect(res.truncated).toBe(false);
    expect(getFullMessage).toHaveBeenCalledTimes(2);
  });

  it("keeps the newest messages when over the cap, and flags truncation", async () => {
    const getThread = vi.fn(async () => ({
      id: "t-1",
      messages: [meta("old"), meta("mid"), meta("new")],
    }));
    const getFullMessage = vi.fn(async (id: string) => full(id, "b"));

    const res = await getFullThreadImpl(
      fakeCtx(),
      { id: "t-1", maxMessages: 2 },
      fakeDeps({ getThread, getFullMessage }),
    );

    // Recent messages carry the live context, so the oldest is the one dropped.
    expect(res.messages.map((m) => m.id)).toEqual(["mid", "new"]);
    expect(res.truncated).toBe(true);
    expect(getFullMessage).not.toHaveBeenCalledWith("old");
  });

  it("clips an oversized body and flags truncation", async () => {
    const getThread = vi.fn(async () => ({ id: "t-1", messages: [meta("m1")] }));
    const getFullMessage = vi.fn(async () => full("m1", "x".repeat(100)));

    const res = await getFullThreadImpl(
      fakeCtx(),
      { id: "t-1", maxBodyChars: 10 },
      fakeDeps({ getThread, getFullMessage }),
    );

    expect(res.messages[0]!.body).toBe("x".repeat(10));
    expect(res.truncated).toBe(true);
  });

  it("leaves a body at exactly the cap untouched", async () => {
    const getThread = vi.fn(async () => ({ id: "t-1", messages: [meta("m1")] }));
    const getFullMessage = vi.fn(async () => full("m1", "x".repeat(10)));

    const res = await getFullThreadImpl(
      fakeCtx(),
      { id: "t-1", maxBodyChars: 10 },
      fakeDeps({ getThread, getFullMessage }),
    );

    expect(res.truncated).toBe(false);
  });

  it("handles an empty thread without calling for bodies", async () => {
    const getThread = vi.fn(async () => ({ id: "t-1", messages: [] }));
    const getFullMessage = vi.fn(async () => full("x", "b"));

    const res = await getFullThreadImpl(
      fakeCtx(),
      { id: "t-1" },
      fakeDeps({ getThread, getFullMessage }),
    );

    expect(res).toEqual({ id: "t-1", messages: [], truncated: false });
    expect(getFullMessage).not.toHaveBeenCalled();
  });
});
