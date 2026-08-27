import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { firstFreeSlot } from "../src/client.js";
import { createEventImpl } from "../src/createEvent.js";
import { listEventsImpl } from "../src/listEvents.js";
import { respondImpl } from "../src/respond.js";
import { getEventImpl } from "../src/getEvent.js";
import { updateEventImpl } from "../src/updateEvent.js";
import { deleteEventImpl } from "../src/deleteEvent.js";
import { findFreeBusyImpl } from "../src/findFreeBusy.js";
import { quickAddImpl } from "../src/quickAdd.js";
import type { GcalDeps, GcalPort } from "../src/client.js";
import type { CalEvent } from "../src/types.js";

const event: CalEvent = {
  id: "ev_1",
  summary: "Design review",
  start: "2026-07-08T15:00:00.000Z",
  end: "2026-07-08T15:30:00.000Z",
  htmlLink: "https://calendar.google.com/event?eid=ev_1",
  attendees: ["a@acme.dev", "b@acme.dev"],
};

function fakeDeps(port: Partial<GcalPort>): GcalDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    gcal: {
      listEvents: port.listEvents ?? (notCalled("listEvents") as any),
      createEvent: port.createEvent ?? (notCalled("createEvent") as any),
      respond: port.respond ?? (notCalled("respond") as any),
      getEvent: port.getEvent ?? (notCalled("getEvent") as any),
      updateEvent: port.updateEvent ?? (notCalled("updateEvent") as any),
      deleteEvent: port.deleteEvent ?? (notCalled("deleteEvent") as any),
      findFreeBusy: port.findFreeBusy ?? (notCalled("findFreeBusy") as any),
      quickAdd: port.quickAdd ?? (notCalled("quickAdd") as any),
    },
  };
}

describe("firstFreeSlot", () => {
  it("returns the gap between two busy blocks when it fits", () => {
    const busy = [
      { start: "2026-07-08T09:00:00.000Z", end: "2026-07-08T10:00:00.000Z" },
      { start: "2026-07-08T11:00:00.000Z", end: "2026-07-08T12:00:00.000Z" },
    ];
    const slot = firstFreeSlot(busy, 30, "2026-07-08T09:00:00.000Z", "2026-07-08T17:00:00.000Z");
    expect(slot).toEqual({
      start: "2026-07-08T10:00:00.000Z",
      end: "2026-07-08T10:30:00.000Z",
    });
  });

  it("returns the start of the window when nothing is busy", () => {
    const slot = firstFreeSlot([], 60, "2026-07-08T09:00:00.000Z", "2026-07-08T17:00:00.000Z");
    expect(slot).toEqual({
      start: "2026-07-08T09:00:00.000Z",
      end: "2026-07-08T10:00:00.000Z",
    });
  });

  it("returns null when no gap is long enough", () => {
    const busy = [{ start: "2026-07-08T09:00:00.000Z", end: "2026-07-08T16:45:00.000Z" }];
    const slot = firstFreeSlot(busy, 30, "2026-07-08T09:00:00.000Z", "2026-07-08T17:00:00.000Z");
    expect(slot).toBeNull();
  });
});

describe("createEventImpl", () => {
  it("delegates to the port (splitting calendarId off) and returns the DTO", async () => {
    const createEvent = vi.fn(async () => event);

    const res = await createEventImpl(
      fakeCtx(),
      {
        calendarId: "team@acme.dev",
        summary: "Design review",
        start: "2026-07-08T15:00:00.000Z",
        end: "2026-07-08T15:30:00.000Z",
        attendees: ["a@acme.dev"],
      },
      fakeDeps({ createEvent }),
    );

    expect(createEvent).toHaveBeenCalledWith("team@acme.dev", {
      summary: "Design review",
      start: "2026-07-08T15:00:00.000Z",
      end: "2026-07-08T15:30:00.000Z",
      attendees: ["a@acme.dev"],
    });
    expect(res).toEqual(event);
  });
});

describe("listEventsImpl", () => {
  it("passes the window to the port and returns DTOs", async () => {
    const listEvents = vi.fn(async () => [event]);

    const res = await listEventsImpl(
      fakeCtx(),
      { timeMin: "2026-07-08T00:00:00.000Z", timeMax: "2026-07-09T00:00:00.000Z", limit: 10 },
      fakeDeps({ listEvents }),
    );

    expect(listEvents).toHaveBeenCalledWith(
      undefined,
      "2026-07-08T00:00:00.000Z",
      "2026-07-09T00:00:00.000Z",
      10,
    );
    expect(res).toEqual([event]);
  });
});

describe("respondImpl", () => {
  it("delegates to the port and echoes the response", async () => {
    const respond = vi.fn(async () => undefined);

    const res = await respondImpl(
      fakeCtx(),
      { eventId: "ev_1", response: "accepted" },
      fakeDeps({ respond }),
    );

    expect(respond).toHaveBeenCalledWith(undefined, "ev_1", "accepted");
    expect(res).toEqual({ eventId: "ev_1", response: "accepted" });
  });
});

describe("getEventImpl", () => {
  it("passes calendarId + eventId to the port and returns the DTO", async () => {
    const getEvent = vi.fn(async () => event);

    const res = await getEventImpl(
      fakeCtx(),
      { calendarId: "team@acme.dev", eventId: "ev_1" },
      fakeDeps({ getEvent }),
    );

    expect(getEvent).toHaveBeenCalledWith("team@acme.dev", "ev_1");
    expect(res).toEqual(event);
  });
});

describe("updateEventImpl", () => {
  it("splits addressing keys off and forwards only the changed fields", async () => {
    const updateEvent = vi.fn(async () => event);

    const res = await updateEventImpl(
      fakeCtx(),
      { eventId: "ev_1", summary: "Renamed", start: "2026-07-08T16:00:00.000Z" },
      fakeDeps({ updateEvent }),
    );

    expect(updateEvent).toHaveBeenCalledWith(undefined, "ev_1", {
      summary: "Renamed",
      start: "2026-07-08T16:00:00.000Z",
    });
    expect(res).toEqual(event);
  });
});

describe("deleteEventImpl", () => {
  it("delegates to the port and reports the deletion", async () => {
    const deleteEvent = vi.fn(async () => undefined);

    const res = await deleteEventImpl(
      fakeCtx(),
      { calendarId: "team@acme.dev", eventId: "ev_1" },
      fakeDeps({ deleteEvent }),
    );

    expect(deleteEvent).toHaveBeenCalledWith("team@acme.dev", "ev_1");
    expect(res).toEqual({ eventId: "ev_1", deleted: true });
  });
});

describe("findFreeBusyImpl", () => {
  it("passes the window + calendar ids to the port and returns the DTO", async () => {
    const busy = [
      {
        calendarId: "primary",
        busy: [{ start: "2026-07-08T15:00:00.000Z", end: "2026-07-08T15:30:00.000Z" }],
      },
    ];
    const findFreeBusy = vi.fn(async () => busy);

    const res = await findFreeBusyImpl(
      fakeCtx(),
      {
        timeMin: "2026-07-08T00:00:00.000Z",
        timeMax: "2026-07-09T00:00:00.000Z",
        calendarIds: ["primary"],
      },
      fakeDeps({ findFreeBusy }),
    );

    expect(findFreeBusy).toHaveBeenCalledWith(
      "2026-07-08T00:00:00.000Z",
      "2026-07-09T00:00:00.000Z",
      ["primary"],
    );
    expect(res).toEqual(busy);
  });
});

describe("quickAddImpl", () => {
  it("passes calendarId + text to the port and returns the DTO", async () => {
    const quickAdd = vi.fn(async () => event);

    const res = await quickAddImpl(
      fakeCtx(),
      { text: "Lunch with Sam tomorrow at noon" },
      fakeDeps({ quickAdd }),
    );

    expect(quickAdd).toHaveBeenCalledWith(
      undefined,
      "Lunch with Sam tomorrow at noon",
    );
    expect(res).toEqual(event);
  });
});
