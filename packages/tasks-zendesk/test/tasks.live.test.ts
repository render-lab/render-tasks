import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { getTicketImpl } from "../src/getTicket.js";
import { searchTicketsImpl } from "../src/searchTickets.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and real Zendesk credentials
// (ZENDESK_SUBDOMAIN + OAuth or API token) plus ZENDESK_LIVE_TICKET_ID are set.
// Read-only by design: no create, reply, update, or bulk-update runs here.
describe.skipIf(!process.env.RUN_LIVE)("zendesk live", () => {
  it("fetches ZENDESK_LIVE_TICKET_ID through the default port", async () => {
    const ticketId = Number(process.env.ZENDESK_LIVE_TICKET_ID);
    const ticket = await getTicketImpl(fakeCtx(), { ticketId });
    expect(ticket.id).toBe(ticketId);
    expect(typeof ticket.subject).toBe("string");
  });

  it("returns one bounded page of search results", async () => {
    const page = await searchTicketsImpl(fakeCtx(), { query: "type:ticket", pageSize: 1 });
    expect(Array.isArray(page.tickets)).toBe(true);
    expect(page.tickets.length).toBeLessThanOrEqual(1);
  });
});
