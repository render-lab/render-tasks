import {
  createHttpClient,
  googleAccessToken,
  type FetchLike,
} from "@render-lab/tasks-core";
import type {
  CalEvent,
  CreateEventInput,
  EventPatch,
  FreeBusyCalendar,
} from "./types.js";

export type { FetchLike };

/**
 * The slice of Google Calendar the tasks need. Impls depend on this port so they
 * can be unit-tested with a fake; the default implementation is `fetch`-backed.
 * Every method returns a JSON-serializable DTO — never a raw API response.
 */
export interface GcalPort {
  listEvents(
    calendarId: string | undefined,
    timeMin: string | undefined,
    timeMax: string | undefined,
    limit: number | undefined,
  ): Promise<CalEvent[]>;
  createEvent(
    calendarId: string | undefined,
    ev: Omit<CreateEventInput, "calendarId">,
  ): Promise<CalEvent>;
  respond(
    calendarId: string | undefined,
    eventId: string,
    response: string,
  ): Promise<void>;
  getEvent(calendarId: string | undefined, eventId: string): Promise<CalEvent>;
  updateEvent(
    calendarId: string | undefined,
    eventId: string,
    changes: EventPatch,
  ): Promise<CalEvent>;
  deleteEvent(calendarId: string | undefined, eventId: string): Promise<void>;
  findFreeBusy(
    timeMin: string,
    timeMax: string,
    calendarIds: string[] | undefined,
  ): Promise<FreeBusyCalendar[]>;
  quickAdd(calendarId: string | undefined, text: string): Promise<CalEvent>;
}

export interface GcalDeps {
  gcal: GcalPort;
}

/**
 * Pure slot finder: given `busy` intervals (ISO start/end), return the first gap
 * of at least `durationMinutes` between `fromIso` and `untilIso`, or `null` if
 * none fits. Extracted so `suggestTime` is unit-testable without the API.
 */
export function firstFreeSlot(
  busy: Array<{ start: string; end: string }>,
  durationMinutes: number,
  fromIso: string,
  untilIso: string,
): { start: string; end: string } | null {
  const durMs = durationMinutes * 60_000;
  const until = Date.parse(untilIso);
  let cursor = Date.parse(fromIso);

  const intervals = busy
    .map((b) => ({ start: Date.parse(b.start), end: Date.parse(b.end) }))
    .filter((b) => b.end > cursor && b.start < until)
    .sort((a, b) => a.start - b.start);

  for (const iv of intervals) {
    if (iv.start - cursor >= durMs) {
      return { start: new Date(cursor).toISOString(), end: new Date(cursor + durMs).toISOString() };
    }
    if (iv.end > cursor) cursor = iv.end;
  }
  if (until - cursor >= durMs) {
    return { start: new Date(cursor).toISOString(), end: new Date(cursor + durMs).toISOString() };
  }
  return null;
}

interface RawEvent {
  id?: string;
  summary?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  htmlLink?: string;
  attendees?: Array<{ email?: string }>;
}

function toCalEvent(raw: RawEvent): CalEvent {
  return {
    id: raw.id ?? "",
    summary: raw.summary ?? "",
    start: raw.start?.dateTime ?? raw.start?.date ?? "",
    end: raw.end?.dateTime ?? raw.end?.date ?? "",
    htmlLink: raw.htmlLink ?? "",
    attendees: (raw.attendees ?? [])
      .map((a) => a.email ?? "")
      .filter((e) => e.length > 0),
  };
}

const BASE = "https://www.googleapis.com/calendar/v3";

/**
 * Default Google Calendar port backed by the REST API.
 *
 * `GOOGLE_ACCESS_TOKEN` (a pre-issued OAuth token) is read lazily on first call
 * per ADR-0007; `GCAL_CALENDAR_ID` defaults to "primary". A non-2xx response
 * throws so the durable task retry fires (ADR-0005).
 */
export function gcalFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): GcalPort {
  const env = opts.env ?? process.env;

  /**
   * Access token for the gcal.* tasks.
   *
   * GOOGLE_ACCESS_TOKEN still takes precedence, so an existing deployment is
   * unaffected. Otherwise a token is minted from
   * GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET/GOOGLE_REFRESH_TOKEN and cached until
   * shortly before it expires - a pre-issued token lasts about an hour, which
   * does not survive a scheduled workflow.
   */
  const token = googleAccessToken({ env, fetchImpl: opts.fetchImpl });

  const cal = (given?: string): string =>
    encodeURIComponent(given ?? env.GCAL_CALENDAR_ID ?? "primary");

  const { call } = createHttpClient({
    baseUrl: BASE,
    auth: async () => ({ authorization: `Bearer ${await token()}` }),
    label: "Google Calendar API",
    fetchImpl: opts.fetchImpl,
  });

  return {
    async listEvents(calendarId, timeMin, timeMax, limit) {
      const params = new URLSearchParams({ singleEvents: "true", orderBy: "startTime" });
      if (timeMin !== undefined) params.set("timeMin", timeMin);
      if (timeMax !== undefined) params.set("timeMax", timeMax);
      if (limit !== undefined) params.set("maxResults", String(limit));
      const data = await call(`/calendars/${cal(calendarId)}/events?${params}`);
      const items: RawEvent[] = Array.isArray(data?.items) ? data.items : [];
      return items.map(toCalEvent);
    },

    async createEvent(calendarId, ev) {
      const data = await call(`/calendars/${cal(calendarId)}/events`, {
        method: "POST",
        body: {
          summary: ev.summary,
          description: ev.description,
          start: { dateTime: ev.start },
          end: { dateTime: ev.end },
          attendees: (ev.attendees ?? []).map((email) => ({ email })),
        },
      });
      return toCalEvent(data);
    },

    async respond(calendarId, eventId, response) {
      // Patch this event with the caller's attendee responseStatus. Google keys
      // attendees by email; "self" is resolved server-side via the token.
      await call(`/calendars/${cal(calendarId)}/events/${eventId}?sendUpdates=all`, {
        method: "PATCH",
        body: { attendees: [{ self: true, responseStatus: response }] },
      });
    },

    async getEvent(calendarId, eventId) {
      const data = await call(
        `/calendars/${cal(calendarId)}/events/${encodeURIComponent(eventId)}`,
      );
      return toCalEvent(data);
    },

    async updateEvent(calendarId, eventId, changes) {
      // PATCH sends only the fields the caller supplied — a partial update.
      const body: Record<string, unknown> = {};
      if (changes.summary !== undefined) body.summary = changes.summary;
      if (changes.description !== undefined) body.description = changes.description;
      if (changes.start !== undefined) body.start = { dateTime: changes.start };
      if (changes.end !== undefined) body.end = { dateTime: changes.end };
      if (changes.attendees !== undefined) {
        body.attendees = changes.attendees.map((email) => ({ email }));
      }
      const data = await call(
        `/calendars/${cal(calendarId)}/events/${encodeURIComponent(eventId)}`,
        { method: "PATCH", body },
      );
      return toCalEvent(data);
    },

    async deleteEvent(calendarId, eventId) {
      // 204 No Content — no JSON body, so read as text.
      await call(
        `/calendars/${cal(calendarId)}/events/${encodeURIComponent(eventId)}`,
        { method: "DELETE", responseType: "text" },
      );
    },

    async findFreeBusy(timeMin, timeMax, calendarIds) {
      const ids =
        calendarIds && calendarIds.length > 0
          ? calendarIds
          : [env.GCAL_CALENDAR_ID ?? "primary"];
      const data = await call(`/freeBusy`, {
        method: "POST",
        body: { timeMin, timeMax, items: ids.map((id) => ({ id })) },
      });
      const calendars: Record<string, { busy?: Array<{ start?: string; end?: string }> }> =
        data?.calendars ?? {};
      return Object.entries(calendars).map(([calendarId, cal]) => ({
        calendarId,
        busy: (cal.busy ?? []).map((b) => ({
          start: b.start ?? "",
          end: b.end ?? "",
        })),
      }));
    },

    async quickAdd(calendarId, text) {
      const data = await call(
        `/calendars/${cal(calendarId)}/events/quickAdd?text=${encodeURIComponent(text)}`,
        { method: "POST" },
      );
      return toCalEvent(data);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: GcalDeps = { gcal: gcalFetchPort() };
