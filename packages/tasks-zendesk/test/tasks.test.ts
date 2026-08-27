import { fakeCtx } from "@render-lab/test-utils";
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { getTicketImpl } from "../src/getTicket.js";
import { searchTicketsImpl } from "../src/searchTickets.js";
import { createTicketImpl } from "../src/createTicket.js";
import { updateTicketImpl } from "../src/updateTicket.js";
import { replyToTicketImpl } from "../src/replyToTicket.js";
import { listTicketCommentsImpl } from "../src/listTicketComments.js";
import { startBulkUpdateImpl } from "../src/startBulkUpdate.js";
import { getJobStatusImpl } from "../src/getJobStatus.js";
import { awaitJobImpl } from "../src/awaitJob.js";
import { incrementalExportTicketsImpl } from "../src/incrementalExportTickets.js";
import { verifyWebhookImpl } from "../src/verifyWebhook.js";
import type { ZendeskDeps, ZendeskPort } from "../src/client.js";
import type { ZendeskComment, ZendeskJob, ZendeskTicket } from "../src/types.js";

const ticket: ZendeskTicket = {
  id: 42,
  subject: "Payment failed",
  description: "card declined",
  status: "open",
  priority: "high",
  requesterId: 7,
  assigneeId: null,
  organizationId: null,
  tags: ["billing"],
  createdAt: "2026-07-13T08:00:00Z",
  updatedAt: "2026-07-13T08:00:00Z",
  customFields: [],
};

const comment: ZendeskComment = {
  id: 5,
  authorId: 7,
  body: "hi",
  public: true,
  createdAt: "2026-07-13T08:00:00Z",
};

const job = (overrides: Partial<ZendeskJob> = {}): ZendeskJob => ({
  id: "job_1",
  status: "completed",
  total: 3,
  progress: 3,
  results: [],
  message: null,
  ...overrides,
});

/** Full ZendeskPort with vi.fn stubs; override only the methods a test needs. */
function stubPort(overrides: Partial<ZendeskPort> = {}): ZendeskPort {
  return {
    getTicket: vi.fn(async () => ticket),
    searchTickets: vi.fn(async () => ({ tickets: [ticket], nextCursor: null, hasMore: false })),
    createTicket: vi.fn(async () => ticket),
    updateTicket: vi.fn(async () => ticket),
    replyToTicket: vi.fn(async () => ticket),
    listTicketComments: vi.fn(async () => ({
      comments: [comment],
      nextCursor: null,
      hasMore: false,
    })),
    startBulkUpdate: vi.fn(async () => ({ id: "job_1", status: "queued" as const })),
    getJobStatus: vi.fn(async () => job()),
    incrementalExportTickets: vi.fn(async () => ({
      tickets: [ticket],
      nextCursor: "cur-1",
      endOfStream: false,
    })),
    ...overrides,
  };
}

function stubDeps(port: ZendeskPort): ZendeskDeps {
  return {
    zendesk: port,
    webhookSecret: () => "secret",
    now: () => new Date("2026-07-13T08:01:00Z"),
  };
}

describe("read tasks", () => {
  it("getTicketImpl delegates by id", async () => {
    const port = stubPort();
    const result = await getTicketImpl(fakeCtx(), { ticketId: 42 }, stubDeps(port));
    expect(port.getTicket).toHaveBeenCalledWith(42);
    expect(result).toEqual(ticket);
  });

  it("searchTicketsImpl forwards the query and cursor without paginating", async () => {
    const port = stubPort();
    const input = { query: "status:open", pageSize: 50, afterCursor: "c-1" };
    const page = await searchTicketsImpl(fakeCtx(), input, stubDeps(port));
    expect(port.searchTickets).toHaveBeenCalledWith(input);
    expect(port.searchTickets).toHaveBeenCalledTimes(1);
    expect(page.tickets).toHaveLength(1);
  });

  it("listTicketCommentsImpl delegates the input", async () => {
    const port = stubPort();
    const input = { ticketId: 42, pageSize: 20 };
    const page = await listTicketCommentsImpl(fakeCtx(), input, stubDeps(port));
    expect(port.listTicketComments).toHaveBeenCalledWith(input);
    expect(page.comments).toEqual([comment]);
  });

  it("getJobStatusImpl reads once, non-blocking", async () => {
    const port = stubPort({ getJobStatus: vi.fn(async () => job({ status: "working" })) });
    const result = await getJobStatusImpl(fakeCtx(), { jobId: "job_1" }, stubDeps(port));
    expect(port.getJobStatus).toHaveBeenCalledWith("job_1");
    expect(result.status).toBe("working");
  });

  it("incrementalExportTicketsImpl forwards a start_time page and a cursor page", async () => {
    const port = stubPort();
    await incrementalExportTicketsImpl(fakeCtx(), { startTime: 1700000000 }, stubDeps(port));
    expect(port.incrementalExportTickets).toHaveBeenCalledWith({ startTime: 1700000000 });
    await incrementalExportTicketsImpl(fakeCtx(), { cursor: "cur-1" }, stubDeps(port));
    expect(port.incrementalExportTickets).toHaveBeenCalledWith({ cursor: "cur-1" });
  });
});

describe("write tasks", () => {
  it("createTicketImpl wraps the ticket in a result", async () => {
    const port = stubPort();
    const result = await createTicketImpl(
      fakeCtx(),
      { subject: "s", comment: { body: "b" } },
      stubDeps(port),
    );
    expect(result).toEqual({ ticket });
  });

  it("updateTicketImpl passes updatedAt and patch through unchanged", async () => {
    const port = stubPort();
    const updateTicket = vi.fn(async () => ticket);
    await updateTicketImpl(
      fakeCtx(),
      { ticketId: 42, updatedAt: "2026-07-13T08:00:00Z", patch: { status: "pending" } },
      { ...stubDeps(port), zendesk: { ...port, updateTicket } },
    );
    expect(updateTicket).toHaveBeenCalledWith({
      ticketId: 42,
      updatedAt: "2026-07-13T08:00:00Z",
      patch: { status: "pending" },
    });
  });

  it("replyToTicketImpl wraps the ticket in a result", async () => {
    const port = stubPort();
    const result = await replyToTicketImpl(
      fakeCtx(),
      { ticketId: 42, body: "thanks", public: true },
      stubDeps(port),
    );
    expect(port.replyToTicket).toHaveBeenCalledWith({ ticketId: 42, body: "thanks", public: true });
    expect(result).toEqual({ ticket });
  });

  it("startBulkUpdateImpl returns the job ref", async () => {
    const port = stubPort();
    const ref = await startBulkUpdateImpl(
      fakeCtx(),
      { tickets: [{ id: 1, updatedAt: "2026-07-13T08:00:00Z", patch: { status: "solved" } }] },
      stubDeps(port),
    );
    expect(ref).toEqual({ id: "job_1", status: "queued" });
  });
});

describe("awaitJobImpl", () => {
  it("returns a completed job", async () => {
    const port = stubPort({ getJobStatus: vi.fn(async () => job({ status: "completed" })) });
    const result = await awaitJobImpl(fakeCtx(), { jobId: "job_1" }, stubDeps(port));
    expect(result.status).toBe("completed");
  });

  it("throws a progress error to re-poll queued and working", async () => {
    for (const status of ["queued", "working"] as const) {
      const port = stubPort({ getJobStatus: vi.fn(async () => job({ status })) });
      await expect(awaitJobImpl(fakeCtx(), { jobId: "job_1" }, stubDeps(port))).rejects.toThrow(
        /still (queued|working)/,
      );
    }
  });

  it("throws a terminal error for failed and killed", async () => {
    for (const status of ["failed", "killed"] as const) {
      const port = stubPort({
        getJobStatus: vi.fn(async () => job({ status, message: "boom" })),
      });
      await expect(awaitJobImpl(fakeCtx(), { jobId: "job_1" }, stubDeps(port))).rejects.toThrow(
        /ended with status/,
      );
    }
  });
});

describe("verifyWebhookImpl", () => {
  const secret = "zendesk-secret";
  const timestamp = "2026-07-13T08:00:00Z";
  const body = '{"type":"zen:event-type:ticket.status_changed","ticket":{"id":42}}';
  const signature = createHmac("sha256", secret).update(timestamp + body).digest("base64");

  it("returns valid true for a good signature within the age window", async () => {
    const port = stubPort();
    const deps: ZendeskDeps = {
      zendesk: port,
      webhookSecret: () => secret,
      now: () => new Date("2026-07-13T08:01:00Z"),
    };
    const result = await verifyWebhookImpl(fakeCtx(), { rawBody: body, signature, timestamp }, deps);
    expect(result).toEqual({ valid: true });
  });

  it("returns valid false for a tampered body", async () => {
    const port = stubPort();
    const deps: ZendeskDeps = {
      zendesk: port,
      webhookSecret: () => secret,
      now: () => new Date("2026-07-13T08:01:00Z"),
    };
    const result = await verifyWebhookImpl(
      fakeCtx(),
      { rawBody: body + "x", signature, timestamp },
      deps,
    );
    expect(result).toEqual({ valid: false });
  });
});
