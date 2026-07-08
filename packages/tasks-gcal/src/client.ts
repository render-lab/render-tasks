import type { CalEvent, CreateEventInput } from "./types.js";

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
}

export interface GcalDeps {
  gcal: GcalPort;
}

/** Minimal fetch shape the port uses (JSON responses). */
export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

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
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.GOOGLE_ACCESS_TOKEN;
    if (!t) {
      throw new Error(
        "GOOGLE_ACCESS_TOKEN is required for the gcal.* tasks.",
      );
    }
    return t;
  };

  const cal = (given?: string): string =>
    encodeURIComponent(given ?? env.GCAL_CALENDAR_ID ?? "primary");

  const call = async (
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<any> => {
    const res = await doFetch(`${BASE}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        authorization: `Bearer ${token()}`,
        "content-type": "application/json",
      },
      ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Google Calendar API ${path} failed: ${res.status} ${detail}`.trim());
    }
    return res.json();
  };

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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: GcalDeps = { gcal: gcalFetchPort() };
