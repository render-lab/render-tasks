import { describe, expect, it, vi } from "vitest";
import { ZendeskUpdateConflictError, zendeskFetchPort } from "../src/client.js";

const ticketJson = (over: Record<string, unknown> = {}) => ({
  id: 1,
  subject: "A",
  status: "open",
  tags: [],
  ...over,
});

describe("zendeskFetchPort", () => {
  it("prefers OAuth and reads it lazily", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: { headers?: Record<string, string> }) => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({ ticket: ticketJson() }),
    }));
    const env: NodeJS.ProcessEnv = { ZENDESK_SUBDOMAIN: "acme" };
    const port = zendeskFetchPort({ fetchImpl, env });
    await expect(port.getTicket(1)).rejects.toThrow("ZENDESK_OAUTH_TOKEN");
    expect(fetchImpl).not.toHaveBeenCalled();
    env.ZENDESK_OAUTH_TOKEN = "oauth";
    await port.getTicket(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toContain(
      "https://acme.zendesk.com/api/v2/tickets/1.json",
    );
    expect(fetchImpl.mock.calls[0]?.[1]?.headers?.authorization).toBe("Bearer oauth");
  });

  it("falls back to API-token Basic auth only when OAuth is absent", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: { headers?: Record<string, string> }) => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({ ticket: ticketJson() }),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: {
        ZENDESK_SUBDOMAIN: "acme",
        ZENDESK_EMAIL: "agent@acme.com",
        ZENDESK_API_TOKEN: "tok",
      },
    });
    await port.getTicket(1);
    const expected = Buffer.from("agent@acme.com/token:tok", "utf8").toString("base64");
    expect(fetchImpl.mock.calls[0]?.[1]?.headers?.authorization).toBe(`Basic ${expected}`);
  });

  it("sends safe_update and updated_stamp", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: { body?: string }) => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({ ticket: ticketJson({ status: "pending" }) }),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    await port.updateTicket({
      ticketId: 1,
      updatedAt: "2026-07-13T08:00:00Z",
      patch: { status: "pending" },
    });
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toContain('"safe_update":true');
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toContain('"updated_stamp":"2026-07-13T08:00:00Z"');
  });

  it("surfaces a 409 as ZendeskUpdateConflictError without hiding it as transient", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 409,
      text: async () => "conflict",
      json: async () => ({}),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    await expect(
      port.updateTicket({
        ticketId: 42,
        updatedAt: "2026-07-13T08:00:00Z",
        patch: { status: "pending" },
      }),
    ).rejects.toBeInstanceOf(ZendeskUpdateConflictError);
    await expect(
      port
        .updateTicket({
          ticketId: 42,
          updatedAt: "2026-07-13T08:00:00Z",
          patch: { status: "pending" },
        })
        .catch((e) => (e as ZendeskUpdateConflictError).ticketId),
    ).resolves.toBe(42);
  });

  it("returns opaque search cursors without auto-paginating", async () => {
    const fetchImpl = vi.fn(async (_url: string) => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({
        results: [ticketJson({ id: 7 })],
        meta: { has_more: true, after_cursor: "cursor-2" },
      }),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    const page = await port.searchTickets({ query: "status:open", pageSize: 50 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toContain("query=status");
    expect(page.tickets).toHaveLength(1);
    expect(page.nextCursor).toBe("cursor-2");
    expect(page.hasMore).toBe(true);
  });

  it("returns null search cursor when there is no next page", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({ results: [], meta: { has_more: false, after_cursor: "ignored" } }),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    const page = await port.searchTickets({ query: "status:open" });
    expect(page.nextCursor).toBeNull();
    expect(page.hasMore).toBe(false);
  });

  it("rejects out-of-range page sizes before any network I/O", async () => {
    const fetchImpl = vi.fn();
    const port = zendeskFetchPort({
      fetchImpl: fetchImpl as never,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    await expect(port.searchTickets({ query: "x", pageSize: 250 })).rejects.toThrow(
      "between 1 and 100",
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("paginates comments with opaque cursors", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({
        comments: [{ id: 5, author_id: 9, body: "hi", public: true, created_at: "2026-07-13" }],
        meta: { has_more: true, after_cursor: "c-next" },
      }),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    const page = await port.listTicketComments({ ticketId: 1, afterCursor: "c-prev" });
    expect(fetchImpl.mock.calls[0]?.[0]).toContain("page%5Bafter%5D=c-prev");
    expect(page.comments).toEqual([
      { id: 5, authorId: 9, body: "hi", public: true, createdAt: "2026-07-13" },
    ]);
    expect(page.nextCursor).toBe("c-next");
  });

  it("uses start_time on the first incremental page and cursor afterward", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({
        tickets: [ticketJson({ id: 3 })],
        after_cursor: "cur-abc",
        end_of_stream: false,
      }),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    await port.incrementalExportTickets({ startTime: 1700000000 });
    expect(fetchImpl.mock.calls[0]?.[0]).toContain("start_time=1700000000");
    expect(fetchImpl.mock.calls[0]?.[0]).not.toContain("cursor=");

    await port.incrementalExportTickets({ cursor: "cur-abc" });
    expect(fetchImpl.mock.calls[1]?.[0]).toContain("cursor=cur-abc");
    expect(fetchImpl.mock.calls[1]?.[0]).not.toContain("start_time=");
  });

  it("lets end_of_stream, not ticket count, drive completion", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "{}",
      json: async () => ({
        tickets: [ticketJson({ id: 3 }), ticketJson({ id: 4 })],
        after_cursor: "cur-end",
        end_of_stream: true,
      }),
    }));
    const port = zendeskFetchPort({
      fetchImpl,
      env: { ZENDESK_SUBDOMAIN: "acme", ZENDESK_OAUTH_TOKEN: "oauth" },
    });
    const page = await port.incrementalExportTickets({ startTime: 1 });
    expect(page.tickets).toHaveLength(2);
    expect(page.endOfStream).toBe(true);
    expect(page.nextCursor).toBe("cur-end");
  });
});
